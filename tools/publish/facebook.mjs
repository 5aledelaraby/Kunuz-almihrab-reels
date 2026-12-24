// Everything this project says to Facebook, in one place (publish-reel.mjs and publish-post.mjs each had their own copy).
//
// The one question that decides whether a post may be sent again is "did Facebook take it?", so every failure says which
// kind it is: `refused` (Facebook answered no: nothing was published) or not (no answer, a broken answer, a server
// error: it may well be public). Nothing here ever repeats a call that could publish something new.
import { setTimeout as pause } from "node:timers/promises";
import { GRAPH_VERSION } from "../shared/ai-label.mjs";
import { limitKind } from "../chain/limits.mjs";

const POSTS_VERSION = "v25.0"; // pictures and text posts, unchanged

export class FacebookError extends Error {
  constructor(what, { http = null, error = null, cause = null } = {}) {
    const parts = [http ? `HTTP ${http}` : null, error?.code ? `code ${error.code}` : null, error?.error_subcode ? `subcode ${error.error_subcode}` : null, error?.type ? `type ${error.type}` : null].filter(Boolean);
    super(`${what} failed (${parts.join(", ") || "no answer"}): ${error?.error_user_msg || error?.message || cause?.message || "no message"}${error?.fbtrace_id ? ` [fbtrace ${error.fbtrace_id}]` : ""}`);
    // Meta puts the useful part in the subcode, the user message and the trace id; keep them all for the log.
    this.meta = { http, code: error?.code ?? null, subcode: error?.error_subcode ?? null, type: error?.type ?? null, userTitle: error?.error_user_title ?? null, userMsg: error?.error_user_msg ?? null, message: error?.message ?? null, fbtraceId: error?.fbtrace_id ?? null };
    this.limit = limitKind(this.meta);
    // Codes 1 and 2 are "unknown" and "service temporarily unavailable": Facebook itself does not say that nothing happened.
    // Code 506 is "duplicate post": the same text is already on the Page.
    this.refused = Boolean(http && http < 500 && error?.code && ![1, 2, 506].includes(error.code));
  }
}

export async function connect({ token, base = process.env.GRAPH_API ?? "https://graph.facebook.com", wantedPage = process.env.REELS_PAGE_ID?.trim(), retryMs = 2000, log = console.log } = {}) {
  if (!token) throw new Error("FB_PAGE_TOKEN missing");
  const secrets = [token];
  const clean = (text) => secrets.reduce((t, s) => t.replaceAll(s, "***"), String(text));
  const call = async (what, url, { method = "GET", auth = `Bearer ${token}`, headers = {}, body, timeout = 60_000 } = {}) => {
    let res;
    try {
      res = await fetch(url, { method, headers: { Authorization: auth, ...headers }, body, signal: AbortSignal.timeout(timeout) });
    } catch (e) {
      throw new FacebookError(what, { cause: e });
    }
    const json = await res.json().catch(() => null);
    if (!res.ok || !json) throw new FacebookError(what, { http: res.ok ? null : res.status, error: json?.error });
    return json;
  };
  // Only for calls that publish nothing by themselves, or that name the video they publish (a second "finish" of the same
  // video cannot make a second Reel). A limit is never answered with another try: that makes the block longer.
  // When one try got no clear answer and a later one was refused, the refusal may only mean "I already did that", so the
  // error is not a clear no any more.
  const insist = async (f) => {
    let unclear = false;
    for (let i = 1; ; i++) {
      try {
        return await f();
      } catch (e) {
        log(`attempt ${i}: ${clean(e.message)}`);
        unclear ||= !e.refused;
        if (i === 3 || e.limit) {
          if (unclear) e.refused = false;
          throw e;
        }
        await pause(retryMs * i);
      }
    }
  };
  const reels = `${base}/${GRAPH_VERSION}`;
  const posts = `${base}/${POSTS_VERSION}`;

  // A Page token knows its own Page (/me is the Page). A user token does not: then the Page and its own token come from
  // /me/accounts (REELS_PAGE_ID picks one when the user manages several; otherwise the name must match).
  const me = await insist(() => call("me", `${reels}/me?fields=id,name`));
  let page = String(me.id);
  const accounts = await call("accounts", `${reels}/me/accounts?fields=id,name,access_token&limit=100`).catch(() => null);
  if (accounts?.data?.length) {
    const hits = accounts.data.filter((p) => (wantedPage ? p.id === wantedPage : /محراب|mihrab/i.test(p.name ?? "")));
    const pick = hits.length === 1 ? hits[0] : accounts.data.length === 1 ? accounts.data[0] : null;
    if (!pick) throw new Error(`the token manages ${accounts.data.length} Pages and none could be chosen; set the variable REELS_PAGE_ID to the Page id`);
    page = pick.id;
    token = pick.access_token;
    secrets.push(token);
    log(`using the Page "${pick.name}" (${accounts.data.length} managed)`);
  }

  const upload = async (edge, bytes, what) => {
    const start = await insist(() => call(`${what}start`, `${reels}/${page}/${edge}`, { method: "POST", body: new URLSearchParams({ upload_phase: "start" }) }));
    const id = String(start.video_id);
    await insist(async () => {
      const r = await call(`${what}upload`, start.upload_url ?? `https://rupload.facebook.com/video-upload/${GRAPH_VERSION}/${id}`, {
        method: "POST",
        auth: `OAuth ${token}`,
        headers: { offset: "0", file_size: String(bytes.length), "Content-Type": "application/octet-stream" },
        body: bytes,
        timeout: 300_000,
      });
      if (r.success === false) throw new FacebookError(`${what}upload`, { cause: new Error("the upload was not taken") });
    });
    return id;
  };

  return {
    clean,
    /** Uploads the video. Nothing is public yet; resolves to the video's id. */
    uploadReel: (bytes) => upload("video_reels", bytes, ""),
    /** Makes an uploaded video public. Naming the video makes a repeat harmless. */
    finishReel: (videoId, fields) =>
      insist(() => call("finish", `${reels}/${page}/video_reels`, { method: "POST", body: new URLSearchParams({ upload_phase: "finish", video_id: videoId, video_state: "PUBLISHED", ...fields }) })),
    /** "public", "error", "never sent" (ready, but nobody asked to publish it) or "working". Throws when unreadable. */
    async reelState(videoId) {
      const s = (await call("status", `${reels}/${videoId}?fields=status`)).status ?? {};
      log("status:", JSON.stringify({ video: s.video_status, up: s.uploading_phase?.status, proc: s.processing_phase?.status, pub: s.publishing_phase?.status }));
      const error = s.processing_phase?.error?.message ?? s.publishing_phase?.error?.message;
      if (s.publishing_phase?.status === "complete") return { state: "public" };
      if (s.video_status === "error" || error) return { state: "error", error: error ?? "unknown" };
      if (s.processing_phase?.status === "complete" && s.publishing_phase?.status === "not_started") return { state: "never sent" };
      return { state: "working" };
    },
    /** One picture post / one text post. Called once, never repeated: see once.mjs for what happens when it fails. */
    async photo(png, caption) {
      const form = new FormData();
      form.set("source", new Blob([png], { type: "image/png" }), "post.png");
      form.set("caption", caption);
      form.set("published", "true");
      const r = await call("photo", `${posts}/${page}/photos`, { method: "POST", body: form, timeout: 180_000 });
      return String(r.post_id ?? r.id);
    },
    async text(message) {
      const r = await call("feed", `${posts}/${page}/feed`, { method: "POST", body: new URLSearchParams({ message, published: "true" }) });
      return String(r.id);
    },
    /** What is really on the Page since `since` (Date): [{ id, message, at }]. */
    async postsSince(since) {
      const r = await call("published posts", `${posts}/${page}/published_posts?fields=id,message,created_time&limit=100&since=${Math.floor(since.getTime() / 1000)}`);
      return (r.data ?? []).map((p) => ({ id: String(p.id), message: p.message ?? "", at: Date.parse(p.created_time) }));
    },
    async story(bytes) {
      const id = await upload("video_stories", bytes, "story ");
      for (let i = 0; i < 12; i++) {
        const s = (await call("story status", `${reels}/${id}?fields=status`)).status ?? {};
        if (s.video_status === "error") throw new Error("story processing error");
        if (s.video_status === "ready" || s.processing_phase?.status === "complete") break;
        await pause(10_000);
      }
      const fin = await call("story finish", `${reels}/${page}/video_stories`, { method: "POST", body: new URLSearchParams({ upload_phase: "finish", video_id: id }) });
      return { id, postId: fin.post_id ? String(fin.post_id) : undefined, taken: fin.success !== false };
    },
  };
}
