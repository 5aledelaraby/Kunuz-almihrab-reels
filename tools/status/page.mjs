// The one page that says what was published today, what failed and why. It is written into README.md of the branch
// `reels-state` together with the posting log, in the same commit, so the page and the log can never disagree. GitHub shows
// it at https://github.com/5aledelaraby/Kunuz-almihrab-reels/tree/reels-state (the owner reads it on his phone, in Arabic).
//
// The repository is public: nothing goes on this page that is not already public on the Facebook Page or in the run logs.
import { cooldown, limitKind } from "../chain/limits.mjs";
import { AI_REELS_PER_DAY, usage } from "../shared/budget.mjs";
import { isOpen, isTaken } from "../shared/log.mjs";

export const STATUS_URL = "https://github.com/5aledelaraby/Kunuz-almihrab-reels/tree/reels-state";
const RUNS = "https://github.com/5aledelaraby/Kunuz-almihrab-reels/actions/runs/";
const DAY = 86_400_000;

const NAMES = {
  am: "ريل قرآن (الصبح)", pm: "ريل قرآن (بالليل)", q1: "سؤال: أكمل الآية", q2: "سؤال: من أي سورة", q3: "سؤال: تجويد اليوم", q4: "سؤال: كام آية", q5: "سؤال: أي قارئ",
  r1: "إجابات أسئلة اليوم", r2: "إجابة التجويد", p2: "صورة: معلومات سورة", p4: "صورة: تفسير آية", i2: "صورة معلومات سورة بلغة تانية",
};
const KINDS = { s: "ريل قرآن", d: "ريل دعاء", e: "ريل آيات مختارة", f: "ريل آيات", z: "ريل آيات", g: "ريل إنجليزي", k: "ريل رمضان", x: "ريل اختبار صوت", y: "ريل تجربة", p: "صورة: قصة نبي", i: "صورة بلغة تانية", t: "بوست نصي للموقع", w: "بوست نصي للموقع" };
export const slotOf = (key) => String(key).split(":").at(-1);
const dayOfKey = (key) => /\d{4}-\d{2}-\d{2}/.exec(key)?.[0] ?? "";
export const nameOf = (slot) => `${NAMES[slot] ?? KINDS[slot[0]] ?? "بوست"} · ${slot}`;

const clock = (t) => (Number.isFinite(new Date(t).getTime()) ? new Intl.DateTimeFormat("ar-EG-u-nu-latn", { hour: "numeric", minute: "2-digit", timeZone: "Africa/Cairo" }).format(new Date(t)) : "؟");
const date = (t, timeZone = "UTC") => new Intl.DateTimeFormat("ar-EG-u-nu-latn", { weekday: "long", day: "numeric", month: "long", timeZone }).format(new Date(t));
const moment = (t) => `${date(t, "Africa/Cairo")} الساعة ${clock(t)}`;

/** Text from outside (an error message) made safe for a public page and a table cell. */
export const tidy = (text) =>
  String(text ?? "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[A-Za-z0-9_-]{32,}/g, "***") // anything that could be a key
    .replace(/[<>|`\\*[\]\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);

/** Why a post failed, in words the owner can act on. The original message follows only when the cause is not known. */
export function reason(e) {
  const code = Number(e?.errorMeta?.code ?? /\bcode (\d+)/.exec(e?.error ?? "")?.[1]) || null;
  const kind = limitKind({ code, http: e?.errorMeta?.http });
  if (kind === "spam") return "فيسبوك وقف النشر مؤقتًا بسبب كترة البوستات (كود 368)";
  if (kind === "throttle") return `فيسبوك حدّد عدد الطلبات مؤقتًا (كود ${code ?? 429})`;
  if (code === 190 || code === 102) return "مفتاح الصفحة انتهى أو اتلغى، ومحتاج مفتاح جديد (كود 190)";
  if (code === 10 || (code >= 200 && code <= 299)) return `مفتاح الصفحة ناقصه صلاحية (كود ${code})`;
  if (e?.stage === "make") return `ماتعملش من الأساس، ومفيش حاجة راحت لفيسبوك: ${tidy(e.error) || "السبب في سجل التشغيلة"}`;
  if (/before it asked Facebook|before Facebook was asked|not on the Page/.test(e?.error ?? "")) return "التشغيلة وقفت قبل ما البوست ينزل";
  return tidy(e?.error) || "السبب مش معروف";
}

const linkOf = (e) => (e.videoId ? `https://www.facebook.com/reel/${e.videoId}` : e.postId ? `https://www.facebook.com/${e.postId}` : null);
const result = (e) => {
  if (e.status === "published") return "✅ نزل";
  if (e.status === "failed") return "❌ فشل";
  return isOpen(e) ? "⏳ لسه مش مؤكد" : tidy(e.status);
};
function details(e) {
  const parts = [];
  if (e.status === "failed") parts.push(reason(e), Number(e.attempts) > 1 ? `عدد المحاولات ${e.attempts}` : "");
  else if (isOpen(e)) parts.push("اتبعت لفيسبوك ومستنيين تأكيده، ومش هيتبعت تاني");
  else if (linkOf(e)) parts.push(`[افتحه](${linkOf(e)})`);
  if (e.backgrounds) parts.push(e.backgrounds.ai ? `${e.backgrounds.ai} صور ذكاء اصطناعي و${e.backgrounds.clips} فيديو` : "خلفيات فيديو");
  if (e.story) parts.push(e.story === "published" ? "ومعاه ستوري" : /^skipped/.test(e.story) ? "من غير ستوري (أطول من دقيقة)" : "الستوري مانزلتش");
  return parts.filter(Boolean).join("، ");
}

const table = (entries) =>
  entries.length
    ? ["| الساعة | البوست | الحالة | تفاصيل |", "|---|---|---|---|", ...entries.map((e) => `| ${clock(e.at)} | ${nameOf(slotOf(e.key))} | ${result(e)} | ${details(e)} |`)].join("\n")
    : "مفيش بوستات.";

/** Paused by the owner: the watchdog saw it, and no run has started since. */
const isPaused = ({ lastRun: run, watch: seen }) => seen?.state === "paused" && Date.parse(seen.at) >= (Date.parse(run?.at) || 0);

/** What still comes today. The list is as old as the last plan, so what went out since is taken off it. */
function stillToCome(state, now) {
  const today = now.toISOString().slice(0, 10);
  if (state.lastRun?.date !== today || isPaused(state) || cooldown(state.reels, now)) return [];
  const done = state.reels.filter((e) => dayOfKey(e.key) === today && isTaken(e)).map((e) => slotOf(e.key));
  return (state.lastRun.left ?? []).filter((s) => !done.includes(s));
}

/** The first line: what is going on right now. */
export function headline(state, now) {
  const run = state.lastRun, seen = state.watch;
  const newest = Math.max(Date.parse(run?.at) || 0, Date.parse(seen?.at) || 0);
  if (isPaused(state)) return "⏸️ **النشر موقوف بقرار منك.** عشان يرجع، خلّي `REELS_MODE` يبقى `publish`.";
  const limited = cooldown(state.reels, now);
  if (limited) return `🚫 **فيسبوك محدّد النشر.** السلسلة مستنية لوحدها لحد ${moment(limited.until)}، ومش هتحاول قبلها.`;
  if (!newest) return "النشر لسه مابدأش.";
  return `✅ **النشر شغال.** آخر تشغيلة الساعة ${clock(newest)}${run?.slot ? `، وكانت بتعمل ${nameOf(run.slot)}` : "، ومكانش فيه بوست مستحق"}.`;
}

export function statusPage(state, now = new Date()) {
  const today = now.toISOString().slice(0, 10);
  const yesterday = new Date(now.getTime() - DAY).toISOString().slice(0, 10);
  const of = (day) => state.reels.filter((e) => dayOfKey(e.key) === day).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const count = (list, f) => list.filter(f).length;
  const sum = (day) => {
    const list = of(day);
    return { up: count(list, (e) => e.status === "published"), bad: count(list, (e) => e.status === "failed"), open: count(list, isOpen) };
  };
  const t = sum(today);
  const ai = usage(state, today);
  const week = Array.from({ length: 7 }, (_, i) => new Date(now.getTime() - (i + 1) * DAY).toISOString().slice(0, 10)).map((d) => ({ d, ...sum(d) })).filter((x) => x.up + x.bad + x.open);
  const left = stillToCome(state, now);
  return `<div dir="rtl">

# حالة النشر على صفحة كنوز المحراب

${headline(state, now)}

**النهارده (${date(now)}):** نزل ${t.up}، وفشل ${t.bad}${t.open ? `، ولسه مش مؤكد ${t.open}` : ""}${left.length ? `، وفاضل ${left.length}` : ""}.

${table(of(today))}
${left.length ? `\n**لسه جاي النهارده:** ${left.map((s) => nameOf(s)).join("، ")}.\n` : ""}
**صور الذكاء الاصطناعي النهارده:** ${ai.reels.length} من ${AI_REELS_PER_DAY} ريلز، ${ai.pictures} صورة.${ai.usedUp ? ` حصة Cloudflare المجانية خلصت الساعة ${clock(ai.usedUp)}، والريلز بتكمّل بالفيديوهات.` : ""}

## امبارح

${table(of(yesterday))}

## آخر أسبوع

${week.length ? ["| اليوم | نزل | فشل |", "|---|---|---|", ...week.map((x) => `| ${date(x.d)} | ${x.up} | ${x.bad} |`)].join("\n") : "مفيش بوستات."}

---

المواعيد بتوقيت القاهرة. يوم النشر بيبدأ الساعة ${clock(`${today}T00:00:00Z`)}. الصفحة دي بتتكتب لوحدها مع كل تشغيلة، وآخر مرة كانت ${moment(now)}.${state.lastRun?.run ? ` [سجل آخر تشغيلة](${RUNS}${state.lastRun.run}).` : ""}

</div>
`;
}
