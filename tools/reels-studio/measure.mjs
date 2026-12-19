/* global process, console */
// Measures a rendered video for the quality gate: ffprobe json, integrated loudness and true peak (EBU R128).
// Usage: node tools/reels-studio/measure.mjs <video.mp4>   -> prints JSON for apps/api/src/reels/gate.ts (parseFfprobe + runGate)
// Needs ffmpeg and ffprobe on PATH. Reads the file only; writes nothing.
import { spawnSync } from "node:child_process";

const file = process.argv[2];
if (!file) {
  console.error("usage: node measure.mjs <video.mp4>");
  process.exit(1);
}
const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`${cmd} failed: ${r.stderr.slice(-300)}`);
  return r;
};

const ffprobe = JSON.parse(
  run("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", file]).stdout,
);
const hasAudio = ffprobe.streams.some((s) => s.codec_type === "audio");

let loudnessLufs = null;
let truePeakDb = null;
if (hasAudio) {
  const err = run("ffmpeg", [
    "-hide_banner",
    "-nostats",
    "-i",
    file,
    "-vn",
    "-af",
    "ebur128=peak=true",
    "-f",
    "null",
    "-",
  ]).stderr;
  const summary = err.slice(err.lastIndexOf("Summary:"));
  const i = /I:\s+(-?[\d.]+)\s+LUFS/.exec(summary);
  const p = /True peak:\s*\n\s*Peak:\s+(-?[\d.]+)\s+dBFS/.exec(summary);
  loudnessLufs = i ? Number(i[1]) : null;
  truePeakDb = p ? Number(p[1]) : null;
}
console.log(JSON.stringify({ file, hasAudio, loudnessLufs, truePeakDb, ffprobe }, null, 2));
