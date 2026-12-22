// Footage library behind the Reels: real moving clips (nature, animals, places) under the recitation.
// config/footage.json is the registry: one record per clip with its source page, licence and the date the licence was checked.
// Clips are NOT stored in this repository. They are downloaded from the source when a Reel is rendered and deleted afterwards.
import { readFileSync, mkdirSync, existsSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";

export function loadRegistry(repo) {
  const reg = JSON.parse(readFileSync(path.join(repo, "config/footage.json"), "utf8"));
  const ok = reg.clips.filter((c) => c.license && c.url && c.page && c.verified);
  if (ok.length !== reg.clips.length) throw new Error("config/footage.json: a clip has no licence, url, page or verification date");
  return ok;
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
