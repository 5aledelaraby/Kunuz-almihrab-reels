// The prompt set for the AI backgrounds. One prompt per cut, built from five independent axes so two Reels in the same
// theme do not look like the same shoot, plus a mood read from the passage itself so the picture suits what the ayat
// are saying and not only the theme's name.
//
// Before 2026-12-23 the prompt was `theme.prompt, <one of ten generic framings>`: every theme shared the same ten
// framings, so AI Reels read as stock photography and repeated a look. The vocabulary here is per theme on purpose.
//
// Nothing here talks to the model; cine.mjs passes the result to aiImage(), which appends the shared style line.

// place: what is in the frame. light: when in the day it is. air: what the weather does. season: what the land is
// doing. framing: how the camera holds it. Every axis is picked independently, so the combinations run into the
// hundreds per theme.
export const THEME_VOCAB = {
  mosques: {
    place: [
      "a great stone mosque with tall minarets",
      "a small whitewashed mosque at the edge of a mountain village",
      "a domed mosque above a wide river valley",
      "an old mosque courtyard with a single cypress",
      "a hilltop mosque with a low wall of rough stone",
    ],
    light: ["first light", "late golden light", "deep blue hour", "pale winter noon", "light through breaking cloud"],
    air: ["thin mist in the valley", "clean still air", "soft haze", "air washed by recent rain", "dust hanging in the light"],
    season: ["early spring green", "dry late summer grass", "bare winter trees", "autumn colours on the hills", "after the harvest"],
    framing: ["wide establishing shot from a distance", "low angle looking up the minaret", "aerial view from high above", "long lens compressing the hills behind", "eye level, the mosque filling the frame"],
  },
  night: {
    place: ["a star filled sky over a silent plain", "the milky way above black mountains", "a still lake holding the stars", "a desert horizon under the whole sky", "aurora over a frozen valley"],
    light: ["moonless dark", "faint moonlight", "the last glow after sunset", "starlight only", "the sky just before dawn"],
    air: ["perfectly clear air", "a thin band of cloud low on the horizon", "cold mist near the ground", "air so dry the stars do not twinkle", "high drifting cloud catching the light"],
    season: ["midwinter", "a warm summer night", "early autumn", "the last cold nights of spring", "high summer with warm air"],
    framing: ["a very wide shot with the horizon low", "looking straight up", "the sky filling nine tenths of the frame", "a long exposure feel with still water", "a distant ridge as a dark line"],
  },
  sea: {
    place: ["turquoise ocean breaking on a wild coast", "a long empty beach at low tide", "cliffs dropping into deep water", "a calm bay with shallow water over sand", "waves crossing open water"],
    light: ["sunrise over the water", "hard midday light", "late afternoon side light", "storm light", "silver light through cloud"],
    air: ["sea spray in the air", "a stiff wind off the water", "flat calm", "a squall passing in the distance", "warm humid air"],
    season: ["high summer", "early winter swell", "spring calm", "late autumn storms", "the first warm days"],
    framing: ["aerial view along the shoreline", "a low shot just above the water", "a wide horizon with the sea filling the frame", "a slow look along the breaking line", "the shore in the foreground, water beyond"],
  },
  water: {
    place: ["a waterfall in a green valley", "a clear river over smooth stones", "a mountain lake with no wind", "a stream under old trees", "a spring rising out of rock"],
    light: ["soft morning light", "sunlight through leaves", "flat overcast light", "warm evening light", "light after rain"],
    air: ["mist rising off the water", "clean cold air", "fine spray", "humid green air", "air still and heavy"],
    season: ["spring melt", "high summer", "autumn with leaves falling", "after the winter thaw", "the dry end of summer"],
    framing: ["a long exposure feel, water like glass", "low over the surface", "a wide view of the valley", "a close look at the falling water", "the pool below filling the frame"],
  },
  flowers: {
    place: ["a field of wild flowers", "one flower head close up", "a slope covered in blossom", "flowers at the edge of a path", "a meadow with tall grass and flowers"],
    light: ["first light with dew", "warm low sun", "soft diffused light", "backlight through petals", "light just after rain"],
    air: ["still air", "a light breeze", "morning mist", "clear dry air", "warm air full of pollen"],
    season: ["early spring", "the height of summer", "late summer", "the first warm week", "autumn with the last flowers"],
    framing: ["a macro shot with shallow depth of field", "a wide field with the sky above", "a low angle through the stems", "a single bloom filling the frame", "a slow look across the meadow"],
  },
  creatures: {
    place: ["birds over open water", "a single bird on a bare branch", "a herd of camels on a plain", "fish over a reef", "a lizard on warm stone"],
    light: ["sunrise", "hard afternoon light", "late golden light", "overcast light", "light before a storm"],
    air: ["clean dry air", "warm air rising", "mist over the water", "dust in the air", "still cold air"],
    season: ["early summer", "the dry season", "autumn migration", "the first cold days", "late spring"],
    framing: ["a long lens isolating the subject", "a wide shot of the flock", "a low angle close to the ground", "the animal small in a large landscape", "a slow pan across the group"],
  },
  desert: {
    place: ["endless sand dunes", "a stony desert plain", "a dry canyon with high walls", "dunes with a single dead tree", "a gravel desert under a huge sky"],
    light: ["sunrise raking light", "hard noon light", "long shadows at sunset", "moonlight", "light through dust"],
    air: ["dry clear air", "sand drifting in the wind", "heat shimmer", "dust haze", "cold clean air"],
    season: ["deep summer heat", "a cold winter morning", "spring after rare rain", "autumn", "the cool end of the year"],
    framing: ["a wide aerial view", "a low shot along a dune edge", "a long lens stacking the ridges", "the horizon cutting the frame", "the sand filling the frame with the sky above"],
  },
  snow: {
    place: ["snow covered mountain peaks", "a frozen lake", "a glacier tongue below a ridge", "a snowy forest clearing", "a wide white plateau"],
    light: ["dawn light on snow", "flat grey winter light", "low sun in a clear sky", "blue hour", "light through falling snow"],
    air: ["snow falling", "cold clear air", "wind blowing snow off the ridge", "freezing mist", "air so cold it hurts"],
    season: ["midwinter", "early snow", "the spring thaw", "late winter", "the first cold snap"],
    framing: ["a wide alpine view", "a low shot across the snow surface", "the peak centred with the sky above", "a long lens on the ridge line", "a high aerial view"],
  },
  rain: {
    place: ["rain on green leaves", "rain falling into a river", "a wet forest after rain", "rain on a still lake", "rain crossing an open field"],
    light: ["grey light", "light breaking through rain", "dim evening light", "pale light after the storm", "the light of a wet morning"],
    air: ["heavy rain in the air", "fine drizzle", "air washed clean", "mist and rain together", "spray off wet leaves"],
    season: ["monsoon", "early spring rain", "autumn rain", "the first rain of summer", "a wet winter"],
    framing: ["a close look at the drops", "a wide grey landscape", "a low angle through wet grass", "the surface of the water filling the frame", "rain in the distance with the near ground sharp"],
  },
  mountains: {
    place: ["a dramatic mountain range", "a single sharp peak", "a high valley between ridges", "cliffs above a forest", "a pass between two mountains"],
    light: ["sun rays breaking through cloud", "alpenglow at sunset", "cold morning light", "hard light with deep shadows", "light after a storm"],
    air: ["cloud below the summit", "clear thin air", "mist filling the valley", "snow blowing off the ridge", "haze in the distance"],
    season: ["high summer", "early snow on the tops", "spring green below the rock", "late autumn", "winter"],
    framing: ["a wide view with the ridge line across the frame", "a low angle making the peak tower", "an aerial view along the range", "the summit small above a large foreground", "a long lens compressing the layers"],
  },
  forest: {
    place: ["an ancient forest", "sunbeams through tall trees", "a misty wood of bare trunks", "a dense jungle edge", "pines on a mountain slope"],
    light: ["light filtering through the canopy", "morning sunbeams", "dim green light", "golden light in the late afternoon", "flat light under cloud"],
    air: ["thick mist between the trunks", "clean damp air", "dust in the light", "air after rain", "cold still air"],
    season: ["early summer green", "autumn colour", "bare winter woods", "spring buds", "late summer"],
    framing: ["looking up the trunks", "a wide view into the depth of the wood", "a low angle through ferns", "a single tree isolated in the frame", "a slow look along the forest floor"],
  },
  sky: {
    place: ["a sky of layered cloud", "a sunset over open land", "a sunrise with high cloud", "a vast blue sky with one cloud", "storm clouds building"],
    light: ["the last light of the day", "first light", "light through cloud", "warm light near the horizon", "dim light before rain"],
    air: ["cloud moving fast", "still air", "haze near the horizon", "clear air high up", "dust in the low air"],
    season: ["high summer", "early autumn", "the end of winter", "spring", "late autumn"],
    framing: ["the sky filling the frame with a low horizon", "a wide shot with land at the bottom", "looking up into the cloud", "the sun just out of frame", "layers of cloud stacked in the frame"],
  },
  wonders: {
    place: ["a strange rock formation", "a natural arch over water", "a cave opening onto a valley", "a lone tree on a bare ridge", "a crater in a plain"],
    light: ["sunrise", "harsh noon light", "sunset", "moonlight", "light before a storm"],
    air: ["clear air", "mist", "dust", "spray", "still cold air"],
    season: ["summer", "winter", "spring", "autumn", "the dry season"],
    framing: ["a wide establishing shot", "a low angle making it loom", "an aerial view", "the subject off centre with space around it", "a long lens isolating it"],
  },
};

// One extra visual idea per picture, the same list for every theme. Every theme's own lists are five long, so on their
// own a ten-cut Reel would come back to the same prompt after the fifth cut; this axis is eight long, which with the
// five-long ones gives forty different combinations before anything repeats.
export const MOMENTS = [
  "a single shaft of light crossing the frame",
  "shadows moving over the ground",
  "a reflection holding the sky",
  "a distant detail at the edge of sight",
  "the near ground dark and the distance lit",
  "mist crossing in front of the subject",
  "a still foreground with movement far off",
  "the frame almost empty, one thing in it",
];

// What the passage is doing, read from its own words. The mood is added as one closing clause rather than more light
// or weather words on purpose: a theme's own light is what makes a night Reel night, and mixing a mood's "soft light"
// into a night sky produces a prompt that contradicts itself and a picture that is neither. The theme decides the
// scene and its light, the passage decides the feeling the scene is painted with.
export const MOODS = [
  { name: "mercy", re: /رحم|غفور|غفار|يغفر|تاب|توب|فضل|رزق|بشر|يسر|قريب|أحب|ودود|سلام|طمأن|سكين/, clause: "a tender, sheltering mood" },
  { name: "awe", re: /سبح|الحمد|خلق|السماوات|الأرض|آيات|عظيم|كبري|أكبر|تبارك|الملك|العرش/, clause: "a vast, awe-struck mood, everything larger than the eye" },
  { name: "warning", re: /عذاب|نار|أليم|خسر|كفر|أنذر|ينذر|حساب|شديد|زلزل|هلك|دمر|قهر/, clause: "a stark, unforgiving mood, nothing soft in the frame" },
  { name: "patience", re: /صبر|صابر|أجر|لا تحزن|معكم|معنا|ابتل|فتن|ثبت|توكل/, clause: "a quiet, steady mood that holds still" },
  { name: "night", re: /ليل|فجر|سحر|قيام|سجد|ذكر|تهجد|أسحار/, clause: "a hushed, inward mood, quiet as a held breath" },
  { name: "provision", re: /رزق|ماء|نبات|ثمر|أنزل|مطر|زرع|نخل|حب|فاكهة/, clause: "a generous, growing mood, the land giving" },
];

export const DEFAULT_MOOD = "still";
const MOOD_CLAUSE = { still: "a calm, still mood" };

// Arabic written with its marks puts a diacritic between the letters of a word, so a word for mercy does not contain
// its bare letters as a run of characters. Strip the marks and normalise the alef forms before looking for a mood.
const bare = (t) =>
  String(t ?? "")
    .replace(/[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]/g, "")
    .replace(/[\u0622\u0623\u0625\u0627\u0671]/g, "\u0627")
    .replace(/\u0649/g, "\u064a")
    .replace(/\u0629/g, "\u0647");

// The mood of a passage: the first mood whose words appear, so a warning ayah never gets the mercy light.
export function moodOf(text) {
  const t = bare(text);
  return MOODS.find((m) => m.re.test(t))?.name ?? DEFAULT_MOOD;
}

const moodClause = (name) => MOODS.find((x) => x.name === name)?.clause ?? MOOD_CLAUSE.still;

const pick = (list, i) => list[((i % list.length) + list.length) % list.length];
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
// A step that shares no factor with the list, so consecutive Reels land on different words on that axis.
const stride = (len) => [2, 3, 5, 7, 11, 13].find((k) => gcd(k, len) === 1) ?? 1;

function parts({ theme, mood, seed = 0, index = 0 }) {
  const v = THEME_VOCAB[theme] ?? THEME_VOCAB.wonders;
  const at = (list, mul = 1) => pick(list, seed * stride(list.length) + index * mul);
  return {
    place: at(v.place),
    light: at(v.light),
    air: at(v.air, 2),
    season: at(v.season),
    framing: at(v.framing, 2),
    moment: at(MOMENTS),
    mood: moodClause(mood),
  };
}

// One prompt for one cut. `index` is the cut inside the Reel, `seed` the Reel number. Every axis steps on its own, so
// two Reels in one theme differ on all five axes, and the cuts of one Reel never share a place.
export function promptFor(args) {
  const p = parts(args);
  return `${p.place}, ${p.light}, ${p.air}, ${p.season}, ${p.framing}, ${p.moment}, ${p.mood}`;
}

// The parts of one prompt, for the tests and the preview table.
export const promptParts = (args) => parts(args);

