// Puts one finished post on the Page, at most once, whatever happens on the way.
//
// Facebook has no "do this only once" for a post, and a run can be killed between "it is public" and "it is written
// down". So the order is turned around: every step is written in the log BEFORE it is taken.
//
//   1. claim the slot         one atomic change of the log; of two runs exactly one gets it
//   2. upload                 nothing is public yet
//   3. write "publishing"     and only if the claim is still ours; no log, no post
//   4. ask Facebook to publish
//   5. write what came of it
//
// A run that finds a slot at step 3 or later and nobody working on it does not post. It asks Facebook what became of it
// (settle): it is public, it is certain that it is not, or nobody can tell. Only the second one is posted again. When in
// doubt the slot stays empty: one post less is a small loss, the same Reel twice is not.
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { AI_LABEL_FIELD } from "../shared/ai-label.mjs";
import { isOpen } from "../shared/log.mjs";

const MIN = 60_000;
/** How long a run may hold a slot. Far more than uploading and publishing take, so nobody is overtaken while working. */
export const LEASE_MS = 45 * MIN;
const STORY_MAX_SECONDS = 60;

// Facebook may change spaces and line ends in a text, never its letters.
const squeeze = (text) => String(text).normalize("NFC").replace(/[\s\u200b-\u200f\u2060\ufeff]+/g, "");
export const fingerprint = (text) => createHash("sha256").update(squeeze(text)).digest("hex");

const find = (state, key) => state.reels.find((e) => e.key === key);
const age = (e, now) => now().getTime() - Date.parse(e.at);
class LostClaim extends Error {}

/** What became of an entry that somebody left open: "published", "gone" (certainly not public) or "unknown". */
export async function whatBecameOf(entry, facebook, { log = console.log, known = new Set() } = {}) {
  if (entry.status === "claimed") return { result: "gone", why: "the run ended before it asked Facebook to publish" };
  try {
    if (entry.videoId) {
      const s = await facebook.reelState(entry.videoId);
      if (s.state === "public") return { result: "published" };
      if (s.state === "error") return { result: "gone", why: `Facebook could not process the video: ${s.error}` };
      if (s.state === "never sent") return { result: "gone", why: "the run ended before Facebook was asked to publish" };
      return { result: "unknown", why: "Facebook is still working on the video" };
    }
    const from = Date.parse(entry.claimedAt ?? entry.at) - 2 * MIN;
    const posts = await facebook.postsSince(new Date(from));
    const same = posts.find((p) => entry.fingerprint && fingerprint(p.message) === entry.fingerprint);
    if (same) return { result: "published", postId: same.id, at: same.at };
    // A post that appeared in those minutes and that the log does not know can only be this one, even if its text reads
    // differently now.
    const stranger = posts.find((p) => p.at >= from && p.at <= Date.parse(entry.at) + 15 * MIN && !known.has(p.id));
    if (stranger) return { result: "published", postId: stranger.id, at: stranger.at };
    return { result: "gone", why: "the post is not on the Page" };
  } catch (e) {
    log(`Facebook could not say what became of ${entry.key}: ${facebook.clean(e.message)}`);
    return { result: "unknown", why: "Facebook could not be asked" };
  }
}

const knownIds = (state) => new Set(state.reels.flatMap((e) => [e.postId, e.storyPostId]).filter(Boolean));

/** Closes every entry that a run left open: `connect` is called only when there is one. */
export async function settle({ store, connect, only, now = () => new Date(), log = console.log }) {
  const state = await store.read();
  const left = state.reels.filter((e) => isOpen(e) && (!only || e.key === only) && age(e, now) >= LEASE_MS && age(e, now) < 48 * 60 * MIN);
  if (!left.length) return state;
  const facebook = await connect();
  let latest = state;
  for (const entry of left) {
    const r = await whatBecameOf(entry, facebook, { log, known: knownIds(state) });
    log(`${entry.key} was left at "${entry.status}": ${r.result}${r.why ? ` (${r.why})` : ""}`);
    if (r.result === "unknown") continue;
    latest = await store.update((s) => {
      const e = find(s, entry.key);
      if (!e || e.status !== entry.status || e.claim !== entry.claim) return false; // somebody else was quicker
      if (r.result === "published") Object.assign(e, { status: "published", settled: true, ...(r.postId ? { postId: r.postId } : {}), ...(r.at ? { at: new Date(r.at).toISOString() } : {}) });
      else Object.assign(e, { status: "failed", settled: true, error: r.why });
    });
  }
  return latest;
}

/**
 * job: { key, kind: "reel" | "photo" | "text", file, caption, ai, story, seconds, entry }
 * Resolves to "published", "already", "busy", "unconfirmed" or "failed".
 */
export async function publishOnce({ job, store, connect, now = () => new Date(), sleep, pollMs = 15_000, log = console.log }) {
  const claim = randomUUID();
  const mark = fingerprint(job.caption);
  let verdict;
  const take = () =>
    store.update((s) => {
      const e = find(s, job.key);
      if (e?.status === "published") return (verdict = "already"), false;
      if (e && isOpen(e)) return (verdict = age(e, now) < LEASE_MS ? "busy" : "left open"), false;
      verdict = "mine";
      const at = now().toISOString();
      const attempts = (e?.status === "failed" ? Number(e.attempts ?? 1) : 0) + 1; // for the "three failures" rule of the plan
      s.reels = s.reels.filter((x) => x.key !== job.key).concat({ ...job.entry, key: job.key, mode: "publish", fingerprint: mark, claim, claimedAt: at, at, attempts, status: "claimed" });
    });
  await take();
  if (verdict === "left open") {
    await settle({ store, connect, only: job.key, now, log });
    await take();
  }
  if (verdict !== "mine") {
    log(verdict === "already" ? "already on the Page; nothing to do" : verdict === "busy" ? "another run is publishing this slot; nothing to do" : "it may already be on the Page and Facebook cannot say; not posting it again");
    return verdict === "left open" ? "unconfirmed" : verdict;
  }

  /** Writes to our entry, and only while it is ours. */
  const note = (fields) =>
    store.update((s) => {
      const e = find(s, job.key);
      if (e?.claim !== claim) throw new LostClaim("another run took this slot over");
      Object.assign(e, fields, { at: now().toISOString() });
    });
  /** After the post is public, a log that cannot be saved must not look like a failed post: the next run settles it. */
  const noteResult = (fields) => note(fields).catch((e) => log(`::warning::the result could not be saved (${e.message}); the next run will ask Facebook`));

  let facebook;
  const failed = async (e) => {
    const text = facebook ? facebook.clean(e.message) : e.message;
    console.error(text);
    await noteResult({ status: "failed", error: text, ...(e.meta ? { errorMeta: e.meta } : {}) });
    return "failed";
  };
  try {
    facebook = await connect();
  } catch (e) {
    return failed(e);
  }

  // The log is the memory, the Page is the truth: if this very text is already there today, the log lost it.
  try {
    const twin = (await facebook.postsSince(new Date(now().getTime() - 26 * 60 * MIN))).find((p) => fingerprint(p.message) === mark);
    if (twin) {
      log(`this post is already on the Page (${twin.id}); the log is corrected`);
      await noteResult({ status: "published", postId: twin.id, settled: true });
      return "already";
    }
  } catch (e) {
    log(`the Page could not be read first (${facebook.clean(e.message)}); going by the log`);
  }

  if (job.kind !== "reel") {
    await note({ status: "publishing" }); // when this fails, nothing is posted
    try {
      const postId = await (job.kind === "text" ? facebook.text(job.caption) : facebook.photo(readFileSync(job.file), job.caption));
      await noteResult({ status: "published", postId });
      log("published " + postId);
      return "published";
    } catch (e) {
      if (e.refused) return failed(e);
      log(`no clear answer from Facebook (${facebook.clean(e.message)}); looking at the Page`);
      await sleep(pollMs);
      const state = await store.read();
      const r = await whatBecameOf(find(state, job.key), facebook, { log, known: knownIds(state) });
      if (r.result === "published") {
        await noteResult({ status: "published", postId: r.postId });
        return "published";
      }
      return "unconfirmed"; // stays "publishing": the next runs ask again before anybody posts it
    }
  }

  const bytes = readFileSync(job.file);
  let videoId;
  try {
    videoId = await facebook.uploadReel(bytes);
  } catch (e) {
    return failed(e);
  }
  await note({ status: "publishing", videoId }); // when this fails, nothing is posted

  // Meta asks for a disclosure on AI content. A disclosure must never cost a Reel: when the field itself is refused, the
  // same video is finished without it and the entry says so (see tools/shared/ai-label.mjs).
  let accepted = false;
  try {
    await facebook.finishReel(videoId, { description: job.caption, [AI_LABEL_FIELD]: String(Boolean(job.ai)) });
    accepted = true;
    await noteResult({ status: "finished", aiLabel: `sent:${Boolean(job.ai)}` });
  } catch (first) {
    let last = first;
    if (first.refused && !first.limit) {
      log("AI label refused, finishing without it");
      try {
        await facebook.finishReel(videoId, { description: job.caption });
        accepted = true;
        await noteResult({ status: "finished", aiLabel: `refused:${Boolean(job.ai)}: ${facebook.clean(first.message).slice(0, 200)}` });
      } catch (second) {
        last = second;
      }
    }
    if (!accepted && last.refused) return failed(last);
    if (!accepted) log("no clear answer from Facebook; asking what became of the video");
  }

  let done = false;
  for (let i = 0; i < 20 && !done; i++) {
    // Right after "finish" the video can be unreadable for a moment (HTTP 400, code 100, seen on 2026-12-19 for g1):
    // that is not a failure, so look again.
    const s = await facebook.reelState(videoId).catch((e) => ({ state: "unreadable", error: facebook.clean(e.message).slice(0, 120) }));
    if (s.state === "public") done = true;
    else if (s.state === "error") return failed(new Error("platform error: " + s.error));
    else if (s.state === "never sent" && !accepted && i >= 4) return failed(new Error("Facebook did not take the request to publish"));
    else await sleep(pollMs);
  }
  if (!done) {
    log("Facebook has not confirmed the Reel yet; the next runs look again, nobody posts it a second time");
    return "unconfirmed";
  }
  await noteResult({ status: "published" });
  log("published " + videoId);

  // The same video as a Page Story. The Reel is already written down, so nothing here can bring it back, and a Story
  // failure never fails the Reel.
  if (job.story) {
    if (!(job.seconds > 0 && job.seconds <= STORY_MAX_SECONDS)) {
      await noteResult({ story: "skipped: longer than 60 s" });
    } else {
      await noteResult({ story: "publishing" });
      try {
        const st = await facebook.story(bytes);
        await noteResult({ story: st.taken ? "published" : "refused", storyVideoId: st.id, ...(st.postId ? { storyPostId: st.postId } : {}) });
        log("story: " + (st.taken ? "published" : "refused"));
      } catch (e) {
        const text = "failed: " + facebook.clean(e.message).slice(0, 300);
        console.error("story " + text);
        await noteResult({ story: text, ...(e.meta ? { storyErrorMeta: e.meta } : {}) });
      }
    }
  }
  return "published";
}
