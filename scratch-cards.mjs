// Draws every picture post for real and measures whether any text runs into another. Posts nothing, needs no secret.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync, copyFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { fitPost } from "./tools/posts/fit.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
writeFileSync("empty.json", '{"reels":[]}');
const jobs = [];
const day = (i) => new Date(Date.parse("2027-01-04") + i * 864e5).toISOString().slice(0, 10);
const part = Number(process.argv[2]);
const sets = [
  () => { for (let i = 0; i < 14; i++) jobs.push(["p1", day(i)]); for (let i = 0; i < 15; i++) jobs.push(["p4", day(i)]); for (let i = 0; i < 4; i++) jobs.push(["p2", day(i)], ["q5", day(i)]); },
  () => { for (let i = 0; i < 56; i++) jobs.push(["i1", day(i)]); },
  () => { for (let i = 0; i < 8; i++) jobs.push(["i2", day(i)]); for (let i = 0; i < 12; i++) jobs.push(["q3", day(i)], ["r2", day(i)], ["q4", day(i)]); },
  () => { for (let i = 0; i < 18; i++) jobs.push(["q1", day(i)], ["q2", day(i)], ["r1", day(i)]); },
];
sets[part]();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1080, height: 1350 } });
mkdirSync("cards", { recursive: true });
const seen = new Set(); let bad = 0, n = 0;
for (const [slot, date] of jobs) {
  const out = `out/${date}-${slot}`;
  try { execFileSync("node", ["tools/posts/publish-post.mjs", slot, out, "empty.json"], { env: { ...process.env, REELS_DATE: date }, stdio: "pipe" }); }
  catch (e) { console.log("NOT MADE", slot, date, String(e.stderr).trim().split("\n").at(-1)); bad++; continue; }
  await page.goto(pathToFileURL(path.resolve(out, "card.html")).href);
  await page.evaluate(() => document.fonts.ready);
  const look = () => page.evaluate(() => [...document.querySelectorAll(".top,.hook,.body,.taf,.foot")].map((e) => getComputedStyle(e).fontSize + "@" + getComputedStyle(e).top).join(" "));
  const before = await look();
  await page.evaluate(fitPost);
  const after = await look();
  if (before !== after) console.log("FITTED", slot, date, before, "->", after);
  const m = await page.evaluate(() => {
    const box = (sel) => { const e = document.querySelector(sel); if (!e || !e.textContent.trim()) return null; const r = document.createRange(); r.selectNodeContents(e); const b = r.getBoundingClientRect(); return { t: Math.round(b.top), b: Math.round(b.bottom), l: Math.round(b.left), r: Math.round(b.right) }; };
    return Object.fromEntries([["top", ".top"], ["hook", ".hook"], ["body", ".body > div"], ["taf", ".taf"], ["foot", ".foot"], ["band", ".band .n"]].map(([k, s]) => [k, box(s)]));
  });
  n++;
  const parts = Object.entries(m).filter(([, v]) => v);
  const over = [];
  for (let i = 1; i < parts.length; i++) if (parts[i][1].t < parts[i - 1][1].b - 6) over.push(`${parts[i - 1][0]}/${parts[i][0]} ${parts[i - 1][1].b - parts[i][1].t}px`);
  for (const [k, v] of parts) if (v.l < 0 || v.r > 1080) over.push(`${k} wider than the picture`);
  if (over.length) { bad++; console.log("OVERLAP", slot, date, over.join(", ")); }
  const kind = slot + (over.length ? "-bad" : before !== after ? "-fitted" : "");
  if (!seen.has(kind)) { seen.add(kind); copyFileSync(path.join(out, "post.png"), `cards/${kind}-${date}.png`); }
}
await browser.close();
console.log(`${n} pictures, ${bad} with a problem`);

// small copies in the log, so they can be looked at without the artifact
for (const f of (await import("node:fs")).readdirSync("cards")) {
  const jpg = execFileSync("convert", [`cards/${f}`, "-resize", "420x", "-quality", "60", "jpg:-"]).toString("base64");
  console.log(`PICTURE ${f} ${jpg}`);
}
