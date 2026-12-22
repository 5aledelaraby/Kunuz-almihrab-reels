// What each Reel looks like: a theme (which clips), a transition, where the text sits and how the camera moves.
// All chosen from the Reel number, so consecutive Reels differ.
const THEMES = [
  ["mosques", /mosque|minaret|kaaba|dome/i, "a great mosque with tall minarets at golden hour, aerial view"],
  ["night", /star|night|moon|aurora|northern lights|galaxy/i, "a star filled night sky with the milky way above a silent landscape"],
  ["sea", /\b(sea|ocean|beach|coast|waves?|bay|island|shore)\b/i, "aerial view of turquoise ocean waves breaking on a wild coast"],
  ["water", /river|waterfall|lake|stream|creek|water/i, "a majestic waterfall in a lush valley, soft mist and sun rays"],
  ["flowers", /flower|rose|bloom|petal|lavender|blossom|tulip/i, "macro of a flower with morning dew, soft light"],
  ["creatures", /bird|flamingo|bee\b|duck|horse|camel|deer|fish|butterfl|animal|swan|turtle/i, "a flock of birds flying over calm water at sunrise"],
  ["desert", /desert|dune|arid|canyon/i, "endless golden sand dunes with long shadows at sunset"],
  ["snow", /snow|ice|winter|glacier|frozen/i, "snow covered mountain peaks above the clouds at dawn"],
  ["rain", /rain|drop|storm|lightning/i, "rain drops on green leaves, dramatic soft light"],
  ["mountains", /mountain|peak|cliff|valley|hill|rock/i, "dramatic mountain range with sun rays breaking through clouds"],
  ["forest", /forest|tree|woods|jungle|leaves|branch/i, "sunbeams through a misty ancient forest"],
  ["sky", /sky|cloud|sunset|sunrise|sun\b/i, "a breathtaking sunset sky with layered clouds"],
  ["wonders", /./, "a breathtaking natural wonder, epic aerial landscape"],
];

export function themedClips(registry) {
  const groups = new Map(THEMES.map(([name]) => [name, []]));
  for (const c of registry) groups.get(THEMES.find(([, re]) => re.test(c.title))[0]).push(c);
  return THEMES.map(([name, , prompt]) => ({ name, prompt, clips: groups.get(name) })).filter((t) => t.clips.length >= 2);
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

export const TRANSITIONS = ["fade", "fadeblack", "dissolve", "zoomin", "smoothup", "smoothleft", "circleopen", "fadewhite", "hblur", "radial", "smoothright"];
export const TEXT_TOPS = [640, 420, 880, 560, 760]; // px from the top of the 1920 frame
export const MOVES = ["in", "out", "left", "right", "up"];
