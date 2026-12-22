// Renders a small set of AI stills to judge the prompt set, and nothing else. Used by .github/workflows/ai-preview.yml
// (workflow_dispatch only) because the Cloudflare credentials live in the repository secrets, not in a workstation.
//
// It calls the same aiImage() the Reels use, with the same size and the same style line, so what comes out is what a
// Reel would get. Each entry is labelled so the picture can be matched to its prompt in the report.
//
// Cost, from the model's own tile pricing (5.37 neurons per input 512 tile, 26.05 per output): a 1088x1920 picture is
// about 310 neurons. Six pictures are about 1,860 of the free 10,000 a day, roughly a fifth of one day's allowance.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { aiImage } from "./ai-image.mjs";
import { promptFor, promptParts } from "./ai-prompts.mjs";

const out = path.resolve(process.argv[2] ?? "ai-preview");
mkdirSync(out, { recursive: true });

// Two Reels of the same theme to show they no longer look like one shoot, then a different theme, a different mood on
// the same theme and seed, and two more themes.
const SPECS = [
  { label: "desert-reel-a", theme: "desert", mood: "mercy", seed: 0, index: 0 },
  { label: "desert-reel-b", theme: "desert", mood: "mercy", seed: 1, index: 0 },
  { label: "desert-warning", theme: "desert", mood: "warning", seed: 0, index: 0 },
  { label: "mountains-awe", theme: "mountains", mood: "awe", seed: 2, index: 0 },
  { label: "sea-still", theme: "sea", mood: "still", seed: 3, index: 0 },
  { label: "mosques-night", theme: "mosques", mood: "night", seed: 4, index: 0 },
];

const made = [];
for (const spec of SPECS) {
  const prompt = promptFor(spec);
  const file = path.join(out, `${spec.label}.jpg`);
  const png = await aiImage(prompt, file, spec.seed * 100 + spec.index);
  const parts = promptParts(spec);
  if (png) made.push({ ...spec, prompt, parts, file: path.basename(png) });
  else made.push({ ...spec, prompt, parts, file: null, failed: true });
  console.error(`${spec.label}: ${png ? "ok" : "FAILED"} — ${prompt}`);
}
writeFileSync(path.join(out, "prompts.json"), JSON.stringify(made, null, 2) + "\n");
const ok = made.filter((m) => m.file).length;
console.error(`${ok} of ${made.length} pictures made, about ${ok * 310} neurons spent`);
process.exit(ok ? 0 : 1);
