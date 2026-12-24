// A small look at a few finished pictures, printed into the log. Posts nothing.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { fitPost } from "./tools/posts/fit.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
writeFileSync("empty.json", '{"reels":[]}');
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1080, height: 1350 }, deviceScaleFactor: 0.4 })).newPage();
for (const [slot, date] of [["i1", "2027-01-10"], ["i1", "2027-01-14"], ["i1", "2027-01-17"], ["p1", "2027-01-16"], ["i1", "2027-01-05"], ["i1", "2027-01-06"], ["p2", "2027-01-05"], ["i2", "2027-01-06"], ["r1", "2027-01-05"], ["q2", "2027-01-05"]]) {
  const out = `out/${date}-${slot}`;
  execFileSync("node", ["tools/posts/publish-post.mjs", slot, out, "empty.json"], { env: { ...process.env, REELS_DATE: date }, stdio: "pipe" });
  await page.goto(pathToFileURL(path.resolve(out, "card.html")).href);
  await page.evaluate(async () => { for (const f of ["80px Q", "44px P", "700 54px P", "44px L0", "700 54px L0", "44px L1", "700 54px L1"]) await document.fonts.load(f, "بAş"); await document.fonts.ready; });
  await page.evaluate(fitPost);
  console.log(`PICTURE ${slot}-${date} ${(await page.screenshot({ type: "jpeg", quality: 55 })).toString("base64")}`);
}
await browser.close();
