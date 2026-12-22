// Optional AI backgrounds: Cloudflare Workers AI (FLUX.2 klein). Runs only when CF_ACCOUNT_ID and CF_AI_TOKEN exist
// (free daily allocation: 10,000 neurons). Any failure returns null and the Reel uses the Mixkit clips instead.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const MODEL = "@cf/black-forest-labs/flux-2-klein-4b";
const STYLE = "ultra realistic cinematic photograph, vertical composition, natural light, rich detail, no people, no faces, no text, no letters, no logos";

export async function aiImage(prompt, file, seed) {
  const id = process.env.CF_ACCOUNT_ID, token = process.env.CF_AI_TOKEN;
  if (!id || !token) return null;
  try {
    const form = new FormData();
    form.append("prompt", `${prompt}, ${STYLE}`);
    form.append("width", "1088");
    form.append("height", "1920");
    form.append("seed", String(seed));
    const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${id}/ai/run/${MODEL}`, {
      method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form, signal: AbortSignal.timeout(120000),
    });
    const body = await res.json().catch(() => null);
    const image = res.ok ? body?.result?.image : null;
    if (!image) {
      // Cloudflare's own reason is the only way to tell a bad token from a model that is not enabled on the
      // account, so it goes to stderr with the status instead of being reduced to a number.
      const why = body?.errors?.[0]?.message ?? body?.error?.message ?? "";
      console.error(`ai image unavailable: HTTP ${res.status}${why ? " - " + String(why).slice(0, 200) : ""}`);
      return null;
    }
    writeFileSync(file, Buffer.from(image, "base64"));
    // The model answers with a JPEG, which is full-range (pc). Every other background in a Reel is a video clip
    // in limited range, and a full-range still makes the encoder write yuvj420p, which the quality gate refuses
    // (that is what happened to every AI Reel before 2026-12-22). One re-encode to PNG puts it in the same world.
    const limited = file.replace(/\.jpe?g$/, ".png");
    execFileSync("ffmpeg", ["-y", "-v", "error", "-i", file, limited]);
    return limited;
  } catch (e) {
    console.error("ai image unavailable: " + e.name);
    return null;
  }
}
