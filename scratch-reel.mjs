// Makes one real Reel with this branch's code (no key, no publishing) and reports what the makers say.
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
const slot = process.argv[2], date = "2027-01-05";
if (slot === "long") {
  // the longest ayah of the Quran, whole on one card: it cannot fit above the footer, so it must be refused
  mkdirSync("out/long", { recursive: true });
  const r = spawnSync("node", ["tools/reels-studio/cine.mjs", "out/long"], { encoding: "utf8", env: { ...process.env, SURAH: "2", FROM: "282", TO: "282", RECITER: "ea:Alafasy_128kbps", AI_PICTURES: "0", EN_SURAH: "Al-Baqarah", TR_JSON: JSON.stringify([{ key: "2:282", text: "word ".repeat(260) }]) } });
  console.log("exit", r.status, r.stderr.trim().slice(-300));
  process.exit(r.status === 2 && /does not fit above the footer/.test(r.stderr) ? 0 : 1);
}
// yesterday's log already has the passage whose turn it is: another one must come
const place = JSON.parse(process.env.RECENT ?? "[]");
writeFileSync("log.json", JSON.stringify({ reels: place.map(([surah, from], i) => ({ key: `2027-01-04:x${i}`, at: "2027-01-04T12:00:00Z", status: "published", surah, from, to: from })) }));
const r = spawnSync("node", ["tools/reels-studio/publish-reel.mjs", slot, `out/${slot}`, "log.json"], { encoding: "utf8", env: { ...process.env, REELS_DATE: date } });
console.log(r.stdout.slice(-3500), r.stderr.slice(-800));
process.exit(r.status);
