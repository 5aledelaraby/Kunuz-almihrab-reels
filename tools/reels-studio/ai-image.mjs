// Optional AI backgrounds: Cloudflare Workers AI (FLUX.2 klein). Runs only when CF_ACCOUNT_ID and CF_AI_TOKEN exist
// (free daily allocation: 10,000 neurons). Any failure returns null and the Reel uses the Mixkit clips instead.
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
    const image = res.ok ? (await res.json())?.result?.image : null;
    if (!image) { console.error("ai image unavailable: HTTP " + res.status); return null; }
    writeFileSync(file, Buffer.from(image, "base64"));
    return file;
  } catch (e) {
    console.error("ai image unavailable: " + e.name);
    return null;
  }
}
