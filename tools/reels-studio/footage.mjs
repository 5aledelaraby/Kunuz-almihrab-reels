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

// within one Reel prefer clips of different kinds (nature, mosque, sky, rain ...): greedy, keeps the pick order otherwise
export function diversify(cands) {
  const kind = (c) => c.category ?? "nature";
  const used = new Set();
  const first = [];
  const rest = [];
  for (const c of cands) {
    if (!used.has(kind(c))) {
      used.add(kind(c));
      first.push(c);
    } else rest.push(c);
  }
  return [...first, ...rest];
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

// ---- Pixabay (optional): used only when the repository secret PIXABAY_API_KEY exists. The key is read from the environment and never printed. ----
// Pixabay videos are royalty-free under the Pixabay Content License. The API asks that results are cached for 24 hours; this runs at most one
// search per Reel and falls back to the Mixkit registry on any problem.
const BAD_TAGS = /\b(people|person|man|men|woman|women|girl|boy|child|children|baby|family|couple|face|portrait|model|party|dance|drink|alcohol|beer|wine|bikini|swimsuit|fashion|city|street|traffic|car|building|house|logo|brand|flag|christmas|santa|halloween|church|cross|statue|buddha|temple|pork|bacon|dog|cat|hand|hands|body|yoga|sport|crowd|tourist|surfer|swimmer|diver|boat|ship|road|highway|village|town)\b/i;

export function pixabayCandidates(json) {
  const hits = Array.isArray(json?.hits) ? json.hits : [];
  return hits
    .filter((h) => h.duration >= 8 && h.pageURL && !BAD_TAGS.test(String(h.tags)))
    .map((h) => {
      const v = h.videos?.large?.url ? h.videos.large : h.videos?.medium;
      return v?.url && v.width >= 1280 ? { id: "pixabay-" + h.id, source: "Pixabay", title: String(h.tags), page: h.pageURL, url: v.url, license: "Pixabay Content License", verified: "api" } : null;
    })
    .filter(Boolean);
}

const QUERIES = ["nature landscape", "ocean waves", "forest trees", "mountains clouds", "waterfall", "sunset sky", "flowers", "river", "desert dunes", "stars night sky", "rain leaves", "birds sky"];

export async function pixabayClip(seed) {
  const key = process.env.PIXABAY_API_KEY;
  if (!key) return null;
  try {
    const q = QUERIES[seed % QUERIES.length];
    const u = `https://pixabay.com/api/videos/?key=${encodeURIComponent(key)}&q=${encodeURIComponent(q)}&video_type=film&category=nature&min_width=1920&safesearch=true&per_page=40&page=${(Math.floor(seed / QUERIES.length) % 3) + 1}`;
    const res = await fetch(u, { headers: { "User-Agent": "Mozilla/5.0" } });
    if (!res.ok) return null;
    const c = pixabayCandidates(await res.json());
    return c.length ? c[seed % c.length] : null;
  } catch {
    return null;
  }
}
