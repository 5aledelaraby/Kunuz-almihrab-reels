// Optional AI backgrounds: Cloudflare Workers AI (FLUX.2 klein), inside the free daily allowance (tools/shared/budget.mjs).
// Always answers with an object: { file } when there is a picture, otherwise { file: null, why }. `spent` says whether the
// picture may have cost neurons, `usedUp` that Cloudflare refused because the free allowance of the day is gone. The Reel
// then uses the video clips.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const MODEL = "@cf/black-forest-labs/flux-2-klein-4b";
const STYLE = "ultra realistic cinematic photograph, vertical composition, natural light, rich detail, no people, no faces, no text, no letters, no logos";

// 3036 is Cloudflare's code for "used up your daily free allocation" (4006 in older answers).
const isUsedUp = (error) => [3036, 4006].includes(Number(error?.code)) || /daily free allocation/i.test(error?.message ?? "");

export async function aiImage(prompt, file, seed, { base = process.env.CLOUDFLARE_API ?? "https://api.cloudflare.com" } = {}) {
  const id = process.env.CF_ACCOUNT_ID, token = process.env.CF_AI_TOKEN;
  const none = (why, more = {}) => {
    console.error("ai image unavailable: " + why);
    return { file: null, why, spent: false, usedUp: false, ...more };
  };
  if (!id || !token) return none("no Cloudflare secrets");
  let res, body;
  try {
    const form = new FormData();
    form.append("prompt", `${prompt}, ${STYLE}`);
    form.append("width", "1088");
    form.append("height", "1920");
    form.append("seed", String(seed));
    res = await fetch(`${base}/client/v4/accounts/${id}/ai/run/${MODEL}`, {
      method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form, signal: AbortSignal.timeout(120000),
    });
    body = await res.json().catch(() => null);
  } catch (e) {
    return none(`no answer from Cloudflare (${e.name})`, { spent: true }); // it may have made the picture all the same
  }
  const image = res.ok ? body?.result?.image : null;
  if (!image) {
    // Cloudflare's own reason is the only way to tell a bad token from a model that is not enabled on the account.
    const error = body?.errors?.[0] ?? body?.error;
    if (isUsedUp(error)) return none("Cloudflare: the free allowance of the day is used up", { usedUp: true });
    return none(`Cloudflare answered HTTP ${res.status}${error?.message ? " - " + String(error.message).slice(0, 200) : ""}`, { spent: res.ok });
  }
  try {
    writeFileSync(file, Buffer.from(image, "base64"));
    // The model answers with a JPEG, which is full-range (pc). Every other background in a Reel is a video clip
    // in limited range, and a full-range still makes the encoder write yuvj420p, which the quality gate refuses
    // (that is what happened to every AI Reel before 2026-12-22). One re-encode to PNG puts it in the same world.
    const limited = file.replace(/\.jpe?g$/, ".png");
    execFileSync("ffmpeg", ["-y", "-v", "error", "-i", file, limited]);
    return { file: limited, spent: true, usedUp: false };
  } catch (e) {
    return none(`the picture could not be converted (${e.name})`, { spent: true });
  }
}
