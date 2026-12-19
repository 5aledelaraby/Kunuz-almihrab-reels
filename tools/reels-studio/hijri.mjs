// Hijri date (Umm al-Qura calendar, as built into Node's ICU) and the caption hashtags.
// The date can differ by one day from a local moon-sighting calendar; it is only used for the on-screen date and hashtags.
const MONTHS = ["محرم","صفر","ربيع الأول","ربيع الآخر","جمادى الأولى","جمادى الآخرة","رجب","شعبان","رمضان","شوال","ذو القعدة","ذو الحجة"];

export function hijriOf(date) {
  const parts = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura-nu-latn", {
    day: "numeric", month: "numeric", year: "numeric", timeZone: "Asia/Riyadh",
  }).formatToParts(date);
  const get = (t) => Number(parts.find((p) => p.type === t).value);
  const month = get("month");
  return { day: get("day"), month, year: get("year"), monthName: MONTHS[month - 1] };
}

const AD = (n) => String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);
export const hijriLabel = (h) => `${AD(h.day)} ${h.monthName} ${AD(h.year)} هـ`;

const tag = (s) => "#" + s.trim().replace(/\s+/g, "_");
const FIXED = ["كنوز المحراب", "القرآن الكريم"];
const POOL = [
  "قرآن", "قرآن_كريم", "تلاوة", "تلاوات", "تلاوة_مؤثرة", "تلاوات_خاشعة", "تلاوة_هادئة", "صوت_جميل", "قراء_القرآن", "ترتيل",
  "آيات_قرآنية", "آيات", "آية_اليوم", "آيات_مؤثرة", "آيات_السكينة", "سور_قصيرة", "سورة", "المصحف", "مصحف_مرتل", "القرآن_نور",
  "تدبر", "تدبر_القرآن", "تفكر", "معاني_القرآن", "هدي_القرآن", "نور_القرآن", "خشوع", "قلوب_خاشعة", "سكينة", "طمأنينة",
  "راحة_نفسية", "هدوء", "راحة_القلب", "سلام_داخلي", "إيمان", "ذكر", "ذكر_الله", "قرب_من_الله", "تقوى", "يقين",
  "إسلاميات", "إسلام", "اسلاميات_هادفة", "محتوى_إسلامي", "ريلز_إسلامية", "فيديو_إسلامي", "مقاطع_إسلامية", "رسائل_إيمانية", "نصيحة_إيمانية", "كلمات_من_القرآن",
  "صدقة_جارية", "صدقة", "علم_ينتفع_به", "نشر_الخير", "خير", "حسنات", "اجر_وثواب", "عمل_صالح", "الحمد_لله", "سبحان_الله",
  "استماع_القرآن", "اسمع_القرآن", "قرآن_بصوت_جميل", "استمع_وتدبر", "أجمل_التلاوات", "تلاوة_قبل_النوم", "قرآن_الفجر", "قرآن_يومي", "ورد_يومي", "ختمة",
];
// n = rotation counter, so each post gets a different mix; the fixed tags are always present.
export function hashtags({ n, date, h, isDua }) {
  const out = FIXED.map(tag);
  const pool = isDua ? ["أدعية", "دعاء_من_القرآن", "أدعية_قرآنية", "دعاء_بعد_الصلاة", ...POOL] : POOL;
  // a small seeded shuffle: every post gets its own 4 different tags from the pool, reproducible for the same n
  let seed = (n + 1) * 2654435761 >>> 0;
  const rnd = () => ((seed = (seed + 0x6d2b79f5) >>> 0), (Math.imul(seed ^ (seed >>> 15), 1 | seed) ^ (seed >>> 7)) >>> 0) / 4294967296;
  const idx = pool.map((_, i) => i);
  for (let k = 0; k < 4; k++) {
    const j = k + Math.floor(rnd() * (idx.length - k));
    [idx[k], idx[j]] = [idx[j], idx[k]];
    out.push(tag(pool[idx[k]]));
  }
  out.push(tag(`${h.day} ${h.monthName}`), tag(h.monthName));
  if (isDua) out.push("#دعاء");
  if (h.month === 9) out.push("#رمضان", "#رمضان_كريم");
  if (h.month === 12 && h.day <= 10) out.push("#عشر_ذي_الحجة");
  if (date.getUTCDay() === 5) out.push("#جمعة_مباركة");
  return [...new Set(out)].join(" ");
}

// Hashtags for the English Reels (slots g1, g2): two fixed tags, five from the pool (seeded by n, so the same post always gets
// the same tags), and the seasonal ones.
const POOL_EN = [
  "QuranRecitation", "QuranTranslation", "QuranInEnglish", "QuranVerses", "IslamicReminders", "Islam", "Muslim", "Reflection",
  "Tadabbur", "Faith", "Iman", "Taqwa", "DailyReminder", "AyahOfTheDay", "QuranDaily", "PeacefulRecitation", "Dhikr", "Sabr",
  "Tawakkul", "Gratitude", "Hope", "Guidance", "Mercy", "Forgiveness", "IslamicQuotes", "LearnQuran", "ListenToQuran",
  "QuranQuotes", "MuslimCommunity", "SoulfulRecitation",
];
export function hashtagsEn({ n, date, h }) {
  const out = ["#KunuzAlMihrab", "#Quran"];
  let seed = (n + 7) * 2654435761 >>> 0;
  const rnd = () => ((seed = (seed + 0x6d2b79f5) >>> 0), (Math.imul(seed ^ (seed >>> 15), 1 | seed) ^ (seed >>> 7)) >>> 0) / 4294967296;
  const idx = POOL_EN.map((_, i) => i);
  for (let k = 0; k < 5; k++) {
    const j = k + Math.floor(rnd() * (idx.length - k));
    [idx[k], idx[j]] = [idx[j], idx[k]];
    out.push("#" + POOL_EN[idx[k]]);
  }
  if (h.month === 9) out.push("#Ramadan", "#RamadanMubarak");
  if (date.getUTCDay() === 5) out.push("#JumuahMubarak");
  return [...new Set(out)].join(" ");
}
