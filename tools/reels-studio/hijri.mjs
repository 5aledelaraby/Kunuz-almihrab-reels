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
  "قرآن", "تلاوة", "تلاوات_خاشعة", "آيات_قرآنية", "راحة_نفسية", "سكينة", "تدبر", "صدقة_جارية", "ذكر", "إسلاميات", "قرآن_كريم", "تلاوة_مؤثرة", "ريلز_إسلامية", "معاني_القرآن", "دعاء",
];
// n = rotation counter, so each post gets a different mix; the fixed tags are always present.
export function hashtags({ n, date, h, isDua }) {
  const out = FIXED.map(tag);
  const pool = isDua ? ["دعاء", "أدعية", "دعاء_مستجاب", ...POOL] : POOL;
  for (let k = 0; k < 4; k++) out.push(tag(pool[(n * 4 + k * 5 + k) % pool.length]));
  out.push(tag(`${h.day} ${h.monthName}`), tag(h.monthName));
  if (isDua) out.push("#دعاء");
  if (h.month === 9) out.push("#رمضان", "#رمضان_كريم");
  if (h.month === 12 && h.day <= 10) out.push("#عشر_ذي_الحجة");
  if (date.getUTCDay() === 5) out.push("#جمعة_مباركة");
  return [...new Set(out)].join(" ");
}
