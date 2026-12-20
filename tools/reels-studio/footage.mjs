// Footage library for the "footage" template: real moving clips (nature, animals, places) behind the recitation.
// config/footage.json is the registry: one record per clip with its source page, licence and the date the licence was checked.
// Clips are NOT stored in this repository. They are downloaded from the source when a Reel is rendered and deleted afterwards.
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";

export function loadRegistry(repo) {
  const reg = JSON.parse(readFileSync(path.join(repo, "config/footage.json"), "utf8"));
  const ok = reg.clips.filter((c) => c.license && c.url && c.page && c.verified);
  if (ok.length !== reg.clips.length) throw new Error("config/footage.json: a clip has no licence, url, page or verification date");
  return ok;
}

const gcd = (a, b) => (b ? gcd(b, a % b) : a);

// n = the Reel counter. Consecutive Reels walk through the library with a step that shares no factor with its size,
// so the same clip does not come back before the whole library has been used.
export function pick(clips, n, count) {
  const L = clips.length;
  const step = [47, 31, 29, 23, 19, 17, 13, 11, 7, 5, 3, 1].find((k) => gcd(k, L) === 1);
  const start = (n * count * step) % L;
  const out = [];
  for (let i = 0; out.length < Math.min(count, L); i++) {
    const c = clips[(start + i * step) % L];
    if (!out.includes(c)) out.push(c);
  }
  return out;
}

// download with curl (retries); returns the local path or null
export function fetchClip(clip, dir) {
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, clip.id + ".mp4");
  if (existsSync(file) && statSync(file).size > 100000) return file;
  for (let k = 0; k < 3; k++) {
    const r = spawnSync("curl", ["-sSL", "-m", "120", "-A", "Mozilla/5.0", "--fail", "-o", file, clip.url], { encoding: "utf8" });
    if (r.status === 0 && existsSync(file) && statSync(file).size > 100000) {
      const p = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", file], { encoding: "utf8" });
      if (p.status === 0 && /\d+,\d+/.test(p.stdout)) return file;
    }
    spawnSync("sleep", [String(2 + k * 3)]);
  }
  return null;
}

const TRANSITIONS = ["fade", "smoothleft", "smoothright", "fadeblack", "dissolve", "circleopen", "smoothup", "wipeleft", "slideleft", "radial"];

// builds one 1080x1920 background video of `total` seconds from the given clips: a slow push-in on every clip,
// a gentle grade, and a different transition between each pair
export function buildBackground(files, total, seed, outFile, FPS = 30) {
  const X = 0.9;
  const N = files.length;
  const L = (total + (N - 1) * X) / N + 0.1;
  const args = ["-y", "-v", "error"];
  for (const f of files) args.push("-stream_loop", "-1", "-t", L.toFixed(2), "-i", f);
  const parts = [];
  files.forEach((_, i) => {
    const z = 0.06 + 0.02 * ((seed + i) % 3);
    const dir = (seed + i) % 2 === 0;
    const zexpr = dir ? `1+${z}*t/${L.toFixed(2)}` : `${1 + z}-${z}*t/${L.toFixed(2)}`;
    parts.push(
      `[${i}:v]fps=${FPS},crop=w='min(iw,ih*9/16)':h='min(ih,iw*16/9)',scale=1080:1920,setsar=1,` +
        `scale=w='trunc(1080*(${zexpr})/2)*2':h='trunc(1920*(${zexpr})/2)*2':eval=frame,crop=1080:1920,` +
        `eq=brightness=-0.06:saturation=1.05:contrast=1.03,format=yuv420p[c${i}]`,
    );
  });
  let last = "c0";
  for (let i = 1; i < N; i++) {
    const tr = TRANSITIONS[(seed * 3 + i * 7) % TRANSITIONS.length];
    const off = (i * (L - X)).toFixed(2);
    parts.push(`[${last}][c${i}]xfade=transition=${tr}:duration=${X}:offset=${off}[x${i}]`);
    last = `x${i}`;
  }
  args.push("-filter_complex", parts.join(";"), "-map", `[${last}]`, "-t", total.toFixed(2), "-r", String(FPS), "-c:v", "libx264", "-preset", "veryfast", "-crf", "17", "-pix_fmt", "yuv420p", outFile);
  const r = spawnSync("ffmpeg", args, { encoding: "utf8", maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error("background build failed: " + String(r.stderr).slice(-500));
  return outFile;
}
