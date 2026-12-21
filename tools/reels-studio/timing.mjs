// Word timing for EveryAyah recitations from quran-align (https://github.com/cpfair/quran-align, CC BY 4.0).
// Downloaded at run time, never stored in the repository. Nothing is estimated: without matching data the ayah shows whole.
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL_ = "https://github.com/cpfair/quran-align/releases/download/release-2016-11-24/quran-align-data-2016-11-24.zip";

export function loadTiming(folder, dir) {
  try {
    mkdirSync(dir, { recursive: true });
    const file = path.join(dir, folder + ".json");
    if (!existsSync(file)) {
      const zip = path.join(dir, "quran-align.zip");
      if (!existsSync(zip)) execFileSync("curl", ["-sfL", "-m", "120", "-o", zip, URL_]);
      execFileSync("unzip", ["-o", "-q", zip, folder + ".json", "-d", dir], { stdio: "ignore" });
    }
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

// segments are [firstWord, endWord (exclusive), fromMs, toMs]; usable only when they cover exactly this ayah's words in order
export function segmentsFor(data, surah, ayah, words) {
  const s = data?.find((x) => x.surah === surah && x.ayah === ayah)?.segments;
  if (!s?.length || s[0][0] !== 0 || s.at(-1)[1] !== words) return null;
  return s.every(([a, z, f, t], i) => z > a && t > f && (i === 0 || (a === s[i - 1][1] && f >= s[i - 1][2]))) ? s : null;
}

// phrases of at most `max` words: break at a mushaf pause mark, otherwise at the reciter's longest pause
export function phrases(words, segs, max = 6) {
  const cut = (i, j) => {
    const from = segs[i][0], to = segs[j - 1][1];
    if (to - from <= max || j - i < 2) return [[i, j]];
    let best = i + 1, score = -Infinity;
    for (let k = i + 1; k < j; k++) {
      const left = segs[k][0] - from, n = to - from;
      const v = (/[\u06d6-\u06dc]/.test(words[segs[k][0] - 1]) ? 1e5 : 0) + (segs[k][2] - segs[k - 1][3]) -
        (Math.abs(left - n / 2) / n) * 1000 - (Math.min(left, n - left) < 2 ? 3000 : 0);
      if (v > score) { score = v; best = k; }
    }
    return [...cut(i, best), ...cut(best, j)];
  };
  return cut(0, segs.length).map(([i, j]) => ({ a: segs[i][0], z: segs[j - 1][1], from: segs[i][2] / 1000, to: segs[j - 1][3] / 1000 }));
}
