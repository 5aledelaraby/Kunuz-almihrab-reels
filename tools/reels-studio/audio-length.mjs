// The real length of a passage's recitation, measured before anything is rendered.
//
// The planning check in publish-reel.mjs used to estimate this from the number of words, which is only as good as the
// pace it assumes. This measures it: the same EveryAyah files the renderer downloads, timed with ffprobe. The sum is
// the raw file durations, so it slightly overstates the audio the Reel actually uses (cine.mjs trims the silence at
// both ends of each ayah), which is the safe direction to be wrong in.
//
// Cost: one small download and one ffprobe per ayah, cached per run, so a passage measured twice is downloaded once.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";

// Facebook's Reels API refuses a Reel longer than this (error 1363128), and the quality gate checks the same number.
export const REEL_LIMIT_SECONDS = 90;

// Returns the measured seconds, or null when it cannot be measured (an unknown reciter, a download that fails, a file
// that will not probe). The caller falls back to the word estimate on null.
export function measurePassageSeconds({ surah, from, to, reciter, cacheDir }) {
  if (!reciter?.startsWith("ea:")) return null;
  const folder = reciter.slice(3);
  mkdirSync(cacheDir, { recursive: true });
  let total = 0;
  for (let a = from; a <= to; a++) {
    const code = String(surah).padStart(3, "0") + String(a).padStart(3, "0");
    const file = path.join(cacheDir, `${folder.replace(/\W/g, "_")}-${code}.mp3`);
    if (!existsSync(file)) {
      const r = spawnSync("curl", ["-sf", "-m", "60", "-A", "kunuz-reels/1.0", "-o", file,
        `https://everyayah.com/data/${folder}/${code}.mp3`]);
      if (r.status !== 0 || !existsSync(file)) return null;
    }
    const p = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8" });
    const d = Number(p.stdout);
    if (!Number.isFinite(d) || d <= 0) return null;
    total += d;
  }
  return Math.round(total * 10) / 10;
}
