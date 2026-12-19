/* global process, console */
// Diagnostic Reel (slot x1): 8 s of Al-Fatihah from each listed reciter, one after the other, with the reciter number
// on screen, encoded with the same audio chain and video settings as every Reel. Played on Facebook it shows which
// reciters' recordings get a dropout. Usage: node audio-test.mjs <outDir> [id,id,...]
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";

const out = path.resolve(process.argv[2] ?? "audiotest");
const ids = (process.argv[3] ?? "3,4,6,7,9,10,97,161,168").split(",").map(Number);
const SEG = 8;
const GAP = 0.4;
mkdirSync(out, { recursive: true });
const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { encoding: "utf8", maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(`${cmd} failed: ${String(r.stderr).slice(-400)}`);
  return r;
};
const UA = { "User-Agent": "kunuz-audiotest/1.0" };
const clips = [];
for (const id of ids) {
  const j = await (await fetch(`https://api.quran.com/api/v4/chapter_recitations/${id}/1?segments=true`, { headers: UA })).json();
  const f = path.join(out, `r${id}.mp3`);
  const res = await fetch(j.audio_file.audio_url, { headers: UA });
  writeFileSync(f, Buffer.from(await res.arrayBuffer()));
  const start = (j.audio_file.timestamps?.[0]?.timestamp_from ?? 0) / 1000;
  const wav = path.join(out, `r${id}.wav`);
  run("ffmpeg", ["-y", "-v", "error", "-ss", String(start), "-t", String(SEG), "-i", f, "-ac", "2", "-ar", "48000",
    "-af", `afade=t=in:d=0.05,afade=t=out:st=${SEG - 0.3}:d=0.3`, wav]);
  clips.push({ id, wav });
}
const listFile = path.join(out, "list.txt");
const sil = path.join(out, "sil.wav");
run("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", `anullsrc=r=48000:cl=stereo`, "-t", String(GAP), sil]);
writeFileSync(listFile, clips.map((c) => `file '${c.wav}'\nfile '${sil}'`).join("\n"));
const joined = path.join(out, "joined.wav");
run("ffmpeg", ["-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", listFile, "-c", "copy", joined]);
const total = clips.length * (SEG + GAP) + 0.6;
const mix = path.join(out, "mix.m4a");
run("ffmpeg", ["-y", "-v", "error", "-i", joined, "-af",
  `adelay=300|300,apad=whole_dur=${total},atrim=0:${total},loudnorm=I=-16:TP=-2.5:LRA=11,alimiter=limit=0.7:level=false`,
  "-c:a", "aac", "-b:a", "192k", "-ar", "48000", mix]);
const font = ["/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf"].find(existsSync);
const draw = clips.map((c, i) => {
  const a = (0.3 + i * (SEG + GAP)).toFixed(2);
  const b = (0.3 + i * (SEG + GAP) + SEG).toFixed(2);
  return `drawtext=${font ? `fontfile=${font}:` : ""}text='${c.id}':fontsize=420:fontcolor=white:x=(w-text_w)/2:y=(h-text_h)/2:enable='between(t,${a},${b})'`;
}).join(",");
const video = path.join(out, "audiotest.mp4");
run("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", `color=c=0x0b1220:s=1080x1920:r=30`, "-i", mix,
  "-vf", `${draw},drawtext=${font ? `fontfile=${font}:` : ""}text='AUDIO TEST':fontsize=70:fontcolor=0xF6D98B:x=(w-text_w)/2:y=420,format=yuv420p`,
  "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-profile:v", "high", "-x264-params", "keyint=60:min-keyint=60:scenecut=0",
  "-c:a", "copy", "-t", String(total), "-movflags", "+faststart", video]);
console.log(video);
