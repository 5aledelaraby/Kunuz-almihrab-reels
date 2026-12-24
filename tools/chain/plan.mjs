// Decides what this run posts: nothing, or ONE slot. It was a script inside reels.yml until 24 December 2026; it is here
// so the tests can run it. The table of slots itself stays in reels.yml.
//
// Usage (from reels.yml): node tools/chain/plan.mjs <reels-log.json>
// Env: EVENT, IN_SLOT, IN_MODE, TABLE, RAMADAN_TABLE. Writes go, slots, mode, date, why and left to $GITHUB_OUTPUT.
import { appendFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { cooldown } from "./limits.mjs";
import { isTaken } from "../shared/log.mjs";

// Never post closer than 90 minutes to the previous attempt: Meta answers with code 368 ("we limit how often you can
// post") long before the daily total looks high.
export const MIN_GAP_MS = 90 * 60 * 1000;
export const WINDOW_HOURS = 10;
export const MAX_ATTEMPTS = 3; // a slot that failed three times today is left alone until tomorrow
const WEEKLY = ["i1", "i2", "i3", "t3", "t4"];
/** The answer posts, and the questions they answer. */
export const ANSWERS = { r1: ["q1", "q2", "q4"], r2: ["q3"] };

export const keyOf = (date, slot) => (/^(p[1-5]|[itqrw][0-9])$/.test(slot) ? `post:${date}:${slot}` : `${date}:${slot}`);

/** The slots of the table that belong to the day of `now`, each with the hour chosen for that day. */
function slotsOfDay(table, now) {
  const day = Math.floor(now.getTime() / 86_400_000);
  return table.split(/\s+/).filter(Boolean).flatMap((row) => {
    const [name, start, idx] = row.split(":");
    const i = Number(idx);
    if (WEEKLY.includes(name) && (day + i) % 7 !== 0) return [];
    if (name === "q5" && (day + i) % 2 !== 0) return [];
    return [{ name, chosen: Number(start) + ((day + i) % 3) }]; // the hour inside the slot's window changes every day
  });
}

/** Whether a slot may still be posted today: not taken, and not failed three times. */
function openToday(entries, now) {
  const done = new Set(entries.filter(isTaken).map((e) => e.key));
  const fails = {};
  for (const e of entries) if (e.status === "failed") fails[e.key] = (fails[e.key] ?? 0) + Number(e.attempts ?? 1);
  const date = now.toISOString().slice(0, 10);
  return (name) => !done.has(keyOf(date, name)) && (fails[keyOf(date, name)] ?? 0) < MAX_ATTEMPTS;
}

/** The questions that went out on the day of `now`: the answer post answers these and no others. */
export function askedToday(entries, now) {
  const date = now.toISOString().slice(0, 10);
  const done = new Set(entries.filter(isTaken).map((e) => e.key));
  return Object.values(ANSWERS).flat().filter((q) => done.has(keyOf(date, q)));
}

/** What is still to come today, for the status page. */
export function leftToday({ table, entries, now }) {
  const open = openToday(entries, now);
  return slotsOfDay(table, now).filter((s) => now.getUTCHours() <= s.chosen + WINDOW_HOURS && open(s.name)).sort((a, b) => a.chosen - b.chosen).map((s) => s.name);
}

/** Every slot of the table that is due at `now`, with the reason when there is none. Pure: no clock, no random. */
export function dueSlots({ table, entries, now }) {
  const log = Array.isArray(entries) ? entries : [];
  const limited = cooldown(log, now);
  if (limited) return { due: [], why: `Facebook is limiting the Page (${limited.kind}); quiet until ${limited.until}`, limited };

  const lastAt = Math.max(
    ...log
      .filter((e) => isTaken(e) || (e.status === "failed" && e.stage !== "make")) // Facebook never heard of a post that was not made
      .map((e) => Date.parse(e.at))
      .filter(Number.isFinite),
    -Infinity,
  );
  if (now.getTime() - lastAt < MIN_GAP_MS) {
    return { due: [], why: `the last post is less than 90 minutes old (${new Date(lastAt).toISOString()})`, limited: null };
  }

  const open = openToday(log, now);
  const hour = now.getUTCHours();
  const slots = slotsOfDay(table, now);
  const stillToCome = slots.filter((s) => hour <= s.chosen + WINDOW_HOURS && open(s.name)).map((s) => s.name);
  const asked = askedToday(log, now);
  // The answers come after their questions, and only when at least one of them was asked today.
  const inOrder = (name) => !ANSWERS[name] || (ANSWERS[name].some((q) => asked.includes(q)) && !ANSWERS[name].some((q) => stillToCome.includes(q)));
  const due = slots.filter((s) => hour >= s.chosen && stillToCome.includes(s.name) && inOrder(s.name)).map((s) => s.name);
  return { due, why: due.length ? `due: ${due.join(" ")}` : "no slot is due at this hour", limited: null };
}

/** The Hijri month (Umm al-Qura, Riyadh time), so the Ramadan slots join the table by themselves. */
export function hijriMonth(now) {
  const parts = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura-nu-latn", { month: "numeric", timeZone: "Asia/Riyadh" }).formatToParts(now);
  return Number(parts.find((x) => x.type === "month")?.value ?? 0);
}

/** The whole decision for one run. `pick` chooses one of the due slots (at random in real use). */
export function planRun({ event, slot, mode, table, ramadanTable = "", entries, now, pick = (a) => a[Math.floor(Math.random() * a.length)] }) {
  // The date is fixed here, once, for the whole run: a run that starts at 23:58 UTC and publishes at 00:05 still
  // belongs to the day it was planned for.
  const date = now.toISOString().slice(0, 10);
  const manual = event === "workflow_dispatch";
  const runMode = manual ? (mode === "publish" ? "publish" : "dry") : "publish";
  // A slot chosen by hand is the owner's own decision: it ignores the spacing and the Facebook cool-down, as before.
  const all = hijriMonth(now) === 9 ? `${table} ${ramadanTable}` : table;
  const left = leftToday({ table: all, entries, now }).join(" ");
  if (manual && slot && slot !== "auto") return { go: true, slots: slot, mode: runMode, date, why: "chosen by hand", left };
  const { due, why } = dueSlots({ table: all, entries, now });
  // One slot per run, picked at random so one that keeps failing cannot block the others.
  const chosen = due.length ? pick(due) : "";
  return { go: Boolean(chosen), slots: chosen, mode: runMode, date, why, left };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let entries = [];
  try {
    entries = JSON.parse(readFileSync(process.argv[2], "utf8")).reels ?? [];
  } catch (e) {
    // An unreadable log would make every slot look new, so nothing is planned rather than posted twice.
    console.error(`the posting log could not be read (${e.message}); nothing is planned`);
    process.exit(1);
  }
  const plan = planRun({
    event: process.env.EVENT,
    slot: process.env.IN_SLOT,
    mode: process.env.IN_MODE,
    table: process.env.TABLE ?? "",
    ramadanTable: process.env.RAMADAN_TABLE,
    entries,
    now: new Date(),
  });
  const lines = Object.entries(plan).map(([k, v]) => `${k}=${v}`).join("\n") + "\n";
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, lines);
  console.log(lines.trim());
}
