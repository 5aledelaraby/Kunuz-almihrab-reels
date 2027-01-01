// What each Reel looks like: a theme (which clips), a transition, where the text sits and how the camera moves.
// All chosen from the Reel number, so consecutive Reels differ.
const THEMES = [
  ["mosques", /mosque|minaret|kaaba|dome/i, "a great mosque with tall minarets at golden hour, aerial view"],
  ["night", /star|night|moon|aurora|northern lights|galaxy/i, "a star filled night sky with the milky way above a silent landscape"],
  ["sea", /\b(sea|ocean|beach|coast|waves?|bay|island|shore)\b/i, "aerial view of turquoise ocean waves breaking on a wild coast"],
  ["water", /river|waterfall|lake|stream|creek|water/i, "a majestic waterfall in a lush valley, soft mist and sun rays"],
  ["flowers", /flower|rose|bloom|petal|lavender|blossom|tulip/i, "macro of a flower with morning dew, soft light"],
  ["creatures", /\b(bird|birds|flamingo|flamingos|bee|bees|duck|ducks|horse|horses|camel|camels|deer|fish|butterfl\w*|animal|animals|swan|swans|turtle|eagle|eagles|parrot|parrots|macaw|macaws|frog|frogs|toad|toads|scorpion|scorpions|chameleon|chameleons|gecko|geckos|lizard|lizards|reptile|reptiles|owl|owls|snake|snakes|ant|ants|beetle|beetles)\b/i, "a flock of birds flying over calm water at sunrise"],
  ["desert", /desert|dune|arid|canyon/i, "endless golden sand dunes with long shadows at sunset"],
  ["snow", /snow|ice|winter|glacier|frozen/i, "snow covered mountain peaks above the clouds at dawn"],
  ["rain", /rain|drop|storm|lightning/i, "rain drops on green leaves, dramatic soft light"],
  ["mountains", /mountain|peak|cliff|valley|hill|rock/i, "dramatic mountain range with sun rays breaking through clouds"],
  ["forest", /forest|tree|woods|jungle|leaves|branch/i, "sunbeams through a misty ancient forest"],
  ["sky", /sky|cloud|sunset|sunrise|sun\b/i, "a breathtaking sunset sky with layered clouds"],
  ["wonders", /./, "a breathtaking natural wonder, epic aerial landscape"],
];

// The height of a clip's file, read from its url (...-2160.mp4, ...-video-1080.mp4). 0 when the url does not say.
export function clipHeight(clip) {
  const m = /-(\d{3,4})\.mp4$/.exec(clip.url ?? "");
  return m ? Number(m[1]) : 0;
}

// Sharpest first, so a theme's cycle starts with its 2160 clips and the soft 720 ones only come up late in the cycle.
export function bySharpness(clips) {
  return [...clips].sort((a, b) => clipHeight(b) - clipHeight(a) || String(a.id).localeCompare(String(b.id)));
}

export function themedClips(registry) {
  const groups = new Map(THEMES.map(([name]) => [name, []]));
  for (const c of registry) groups.get(THEMES.find(([, re]) => re.test(c.title))[0]).push(c);
  return THEMES.map(([name, , prompt]) => ({ name, prompt, clips: bySharpness(groups.get(name)) })).filter((t) => t.clips.length >= 2);
}

// Which theme a Reel uses. Only themes with enough clips for the Reel's cuts are candidates, so a Reel never asks a
// small theme for more backgrounds than it has; the previous Reel's theme is left out while another theme fits, so two
// Reels in a row do not look the same. When no theme is big enough, the biggest one is used rather than a smaller one.
// Deterministic in the Reel number: the same Reel always gets the same theme.
export function pickTheme(themes, seed, need, prev) {
  if (!themes.length) return null;
  const fits = themes.filter((t) => t.clips.length >= need);
  const pool = fits.length ? fits : [themes.reduce((a, b) => (b.clips.length > a.clips.length ? b : a))];
  const fresh = pool.filter((t) => t.name !== prev);
  const pick = fresh.length ? fresh : pool;
  return pick[seed % pick.length];
}

const gcd = (a, b) => (b ? gcd(b, a % b) : a);
const STEPS = [47, 31, 29, 23, 19, 17, 13, 11, 7, 5, 3, 1];
// a step that shares no factor with the list walks all of it before anything comes back
const stepFor = (L) => STEPS.find((k) => gcd(k, L) === 1);
// the same, but never a step that would only walk the list forwards or backwards, so the order reads as varied
const wideStepFor = (L) => STEPS.filter((k) => gcd(k, L) === 1).find((k) => k % L !== 1 && k % L !== L - 1) ?? stepFor(L);
// walk through one theme so that a clip returns only after the theme has been used up
export function walk(clips, turn, count) {
  const L = clips.length;
  const step = stepFor(L);
  return Array.from({ length: Math.min(count, L) }, (_, i) => clips[((turn * count + i) * step) % L]);
}

// exactly `count` items from `list`, cycling when the list is shorter than the Reel: the step shares no factor
// with the list, so the same picture never comes twice in a row and the repeats are spread as far apart as possible
export function spread(list, count, turn = 0) {
  const L = list.length;
  const step = wideStepFor(L) ?? 1;
  return Array.from({ length: count }, (_, i) => list[(turn * count + i * step) % L]);
}

// One cut-to-cut transition for every Reel: a short cross-fade, so the picture comes and goes softly instead of
// wiping, sweeping or spinning. The text layer is composited after the backgrounds and each phrase's text is only on
// screen inside its own window, so a cross-fade never shows two phrases at once; a short fade also keeps the words
// from dissolving while they are being read.
export const TRANSITION = "fade";
// how long the cross-fade lasts, centred on the cut (seconds)
export const CROSSFADE = 0.5;
export const TEXT_TOPS = [640, 460, 880, 560, 760]; // px from the top of the 1920 frame, all below the logo
export const MOVES = ["in", "out", "left", "right", "up"];

// How a phrase's text layer arrives. Owner's decision 2026-12-23: it must never be partly faded while it is being
// read, and two phrases must never be on screen together. The opening phrase has the 0.4 s of silence in front of the
// recitation to itself, so it fades in there; every later phrase's layer opens only 0.1 s before its first word, so it
// arrives at full opacity at once. Both carry the same small rise, which is motion rather than transparency.
export const TEXT_RISE_PX = 18;
export const TEXT_RISE_SEC = 0.4;

// Length of the fade-in for one phrase, in seconds: 0 means it arrives at full opacity. `start` is the phrase's first
// word, `windowStart` the moment its text layer opens.
export function textFadeIn(index, start, windowStart) {
  if (index > 0) return 0;
  return Math.min(0.45, Math.max(0.1, start - windowStart));
}
