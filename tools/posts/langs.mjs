// Text of the posts in other languages. Only frames and hooks are written here; the Quran text always stays Arabic
// (Tanzil) and no translation of the Quran's meaning is used (translations have their own rights holders).
const NAMES_LATIN = { إبراهيم: "Ibrahim", نوح: "Nuh", يوسف: "Yusuf", يعقوب: "Yaqub", موسى: "Musa", أيوب: "Ayyub", سليمان: "Sulayman", زكريا: "Zakariya", عيسى: "Isa", محمد: "Muhammad", إسماعيل: "Ismail", شعيب: "Shuayb", إدريس: "Idris" };
const NAMES_AR = { إبراهيم: "ابراہیم", نوح: "نوح", يوسف: "یوسف", يعقوب: "یعقوب", موسى: "موسیٰ", أيوب: "ایوب", سليمان: "سلیمان", زكريا: "زکریا", عيسى: "عیسیٰ", محمد: "محمد", إسماعيل: "اسماعیل", شعيب: "شعیب", إدريس: "ادریس" };
const NAMES_FA = { إبراهيم: "ابراهیم", نوح: "نوح", يوسف: "یوسف", يعقوب: "یعقوب", موسى: "موسی", أيوب: "ایوب", سليمان: "سلیمان", زكريا: "زکریا", عيسى: "عیسی", محمد: "محمد", إسماعيل: "اسماعیل", شعيب: "شعیب", إدريس: "ادریس" };
const L = (o) => o;
export const LANGS = [
  L({ code: "en", discover: "Discover on Kunuz Al-Mihrab: ", dir: "ltr", site: "en", names: NAMES_LATIN, pbuh: ["peace be upon him", "peace and blessings be upon him"],
    prophetTitle: (n, p) => `From the story of Prophet ${n} (${p})`, prophetHook: (n) => `A verse about Prophet ${n}. Do you know it?`, surahTitle: (n) => `Surah ${n}`, surahHook: "How much do you know about this surah? 🤔",
    meccan: "Meccan", medinan: "Medinan", verses: (n) => `${n} verses`, mushaf: (n) => `Number ${n} in the Mushaf`, rev: (n) => `Order of revelation: ${n}`, read: "Read and listen:", src: "Surah data: Quran Foundation (Quran.com)", textSrc: "Quran text: Tanzil Project (tanzil.net)",
    tags: ["Quran", "QuranRecitation", "Islam", "IslamicReminders", "QuranVerses", "Muslim", "Faith", "Reflection"], pTag: "StoriesOfTheProphets", sTag: "QuranFacts" }),
  L({ code: "ms", discover: "Terokai di Kunuz Al-Mihrab: ", dir: "ltr", site: "en", names: NAMES_LATIN, pbuh: ["alaihissalam", "sallallahu 'alaihi wasallam"],
    prophetTitle: (n, p) => `Kisah Nabi ${n} (${p})`, prophetHook: (n) => `Satu ayat tentang Nabi ${n}. Adakah anda tahu?`, surahTitle: (n) => `Surah ${n}`, surahHook: "Sejauh mana anda kenal surah ini? 🤔",
    meccan: "Makkiyyah", medinan: "Madaniyyah", verses: (n) => `${n} ayat`, mushaf: (n) => `Nombor ${n} dalam mushaf`, rev: (n) => `Urutan penurunan: ${n}`, read: "Baca dan dengar:", src: "Data surah: Quran Foundation (Quran.com)", textSrc: "Teks Al-Quran: Projek Tanzil (tanzil.net)",
    tags: ["AlQuran", "BacaanQuran", "Islam", "AyatAlQuran", "Muslim", "Tadabbur", "Dakwah", "IslamMalaysia"], pTag: "KisahNabi", sTag: "SuratAlQuran" }),
  L({ code: "id", discover: "Jelajahi di Kunuz Al-Mihrab: ", dir: "ltr", site: "en", names: NAMES_LATIN, pbuh: ["'alaihis salam", "shallallahu 'alaihi wa sallam"],
    prophetTitle: (n, p) => `Kisah Nabi ${n} (${p})`, prophetHook: (n) => `Satu ayat tentang Nabi ${n}. Tahukah kamu?`, surahTitle: (n) => `Surah ${n}`, surahHook: "Seberapa kenal kamu dengan surah ini? 🤔",
    meccan: "Makkiyah", medinan: "Madaniyah", verses: (n) => `${n} ayat`, mushaf: (n) => `Urutan ke-${n} dalam mushaf`, rev: (n) => `Urutan turunnya: ${n}`, read: "Baca dan dengarkan:", src: "Data surah: Quran Foundation (Quran.com)", textSrc: "Teks Al-Qur'an: Proyek Tanzil (tanzil.net)",
    tags: ["AlQuran", "TilawahQuran", "Islam", "AyatAlQuran", "Muslim", "Tadabbur", "Dakwah", "IslamIndonesia"], pTag: "KisahNabi", sTag: "SurahAlQuran" }),
  L({ code: "tr", discover: "Kunuz Al-Mihrab'da keşfedin: ", dir: "ltr", site: "en", names: NAMES_LATIN, pbuh: ["a.s.", "s.a.v."],
    prophetTitle: (n, p) => `Hz. ${n} (${p}) kıssasından`, prophetHook: (n) => `Hz. ${n} hakkında bir ayet. Biliyor muydunuz?`, surahTitle: (n) => `${n} Suresi`, surahHook: "Bu sureyi ne kadar tanıyorsunuz? 🤔",
    meccan: "Mekkî", medinan: "Medenî", verses: (n) => `${n} ayet`, mushaf: (n) => `Mushaftaki sırası: ${n}`, rev: (n) => `Nüzul sırası: ${n}`, read: "Oku ve dinle:", src: "Sure verileri: Quran Foundation (Quran.com)", textSrc: "Kur'an metni: Tanzil Projesi (tanzil.net)",
    tags: ["Kuran", "KuranıKerim", "İslam", "Ayet", "Müslüman", "Tefekkür", "KuranTilaveti", "DiniSohbet"], pTag: "PeygamberKıssaları", sTag: "KuranSureleri" }),
  L({ code: "fr", discover: "Découvrez sur Kunuz Al-Mihrab : ", dir: "ltr", site: "en", names: NAMES_LATIN, pbuh: ["paix sur lui", "paix et bénédictions sur lui"],
    prophetTitle: (n, p) => `Du récit du Prophète ${n} (${p})`, prophetHook: (n) => `Un verset sur le Prophète ${n}. Le connaissez-vous ?`, surahTitle: (n) => `Sourate ${n}`, surahHook: "Que savez-vous de cette sourate ? 🤔",
    meccan: "Mecquoise", medinan: "Médinoise", verses: (n) => `${n} versets`, mushaf: (n) => `N° ${n} dans le Mushaf`, rev: (n) => `Ordre de révélation : ${n}`, read: "Lire et écouter :", src: "Données des sourates : Quran Foundation (Quran.com)", textSrc: "Texte du Coran : Projet Tanzil (tanzil.net)",
    tags: ["Coran", "RécitationDuCoran", "Islam", "VersetDuCoran", "Musulman", "Rappel", "Foi", "RappelsIslamiques"], pTag: "RécitsDesProphètes", sTag: "SouratesDuCoran" }),
  L({ code: "es", discover: "Descubre en Kunuz Al-Mihrab: ", dir: "ltr", site: "en", names: NAMES_LATIN, pbuh: ["la paz sea con él", "la paz y las bendiciones sean con él"],
    prophetTitle: (n, p) => `De la historia del Profeta ${n} (${p})`, prophetHook: (n) => `Un versículo sobre el Profeta ${n}. ¿Lo conoces?`, surahTitle: (n) => `Sura ${n}`, surahHook: "¿Cuánto sabes de esta sura? 🤔",
    meccan: "Mequina", medinan: "Medinense", verses: (n) => `${n} versículos`, mushaf: (n) => `Número ${n} en el Mushaf`, rev: (n) => `Orden de revelación: ${n}`, read: "Lee y escucha:", src: "Datos de las suras: Quran Foundation (Quran.com)", textSrc: "Texto del Corán: Proyecto Tanzil (tanzil.net)",
    tags: ["Corán", "RecitaciónDelCorán", "Islam", "VersículosDelCorán", "Musulmán", "Reflexión", "Fe", "RecordatoriosIslámicos"], pTag: "HistoriasDeLosProfetas", sTag: "SurasDelCorán" }),
  L({ code: "ur", discover: "کنوز المحراب میں دیکھیں: ", dir: "rtl", site: "en", names: NAMES_AR, pbuh: ["علیہ السلام", "صلی اللہ علیہ وسلم"],
    prophetTitle: (n, p) => `حضرت ${n} (${p}) کے قصے سے`, prophetHook: (n) => `حضرت ${n} کے بارے میں ایک آیت۔ کیا آپ جانتے ہیں؟`, surahTitle: (n) => `سورۃ ${n}`, surahHook: "اس سورت کے بارے میں آپ کیا جانتے ہیں؟ 🤔",
    meccan: "مکی", medinan: "مدنی", verses: (n) => `${n} آیات`, mushaf: (n) => `مصحف میں نمبر ${n}`, rev: (n) => `نزول کی ترتیب: ${n}`, read: "پڑھیں اور سنیں:", src: "سورتوں کا ڈیٹا: Quran Foundation (Quran.com)", textSrc: "قرآن کا متن: Tanzil پروجیکٹ (tanzil.net)",
    tags: ["قرآن", "تلاوت", "اسلام", "آیت", "مسلمان", "تدبر", "دین", "قرآن_کریم"], pTag: "قصص_الانبیاء", sTag: "سورتیں" }),
  L({ code: "fa", discover: "در کنوز المحراب ببینید: ", dir: "rtl", site: "en", names: NAMES_FA, pbuh: ["علیه‌السلام", "صلی‌الله علیه و سلم"],
    prophetTitle: (n, p) => `از داستان پیامبر ${n} (${p})`, prophetHook: (n) => `آیه‌ای درباره پیامبر ${n}. می‌دانید کدام است؟`, surahTitle: (n) => `سوره ${n}`, surahHook: "درباره این سوره چه می‌دانید؟ 🤔",
    meccan: "مکی", medinan: "مدنی", verses: (n) => `${n} آیه`, mushaf: (n) => `شماره ${n} در مصحف`, rev: (n) => `ترتیب نزول: ${n}`, read: "بخوانید و بشنوید:", src: "داده‌های سوره‌ها: Quran Foundation (Quran.com)", textSrc: "متن قرآن: پروژه تنزیل (tanzil.net)",
    tags: ["قرآن", "تلاوت", "اسلام", "آیه", "مسلمان", "تدبر", "قرآن_کریم", "معارف_اسلامی"], pTag: "قصه_پیامبران", sTag: "سوره‌های_قرآن" }),
];
export const FIXED_INTL = "#كنوز_المحراب #KunuzAlMihrab";
export function intlHashtags(lang, n, extra) {
  let seed = (n + 7) * 2654435761 >>> 0;
  const rnd = () => ((seed = (seed + 0x6d2b79f5) >>> 0), (Math.imul(seed ^ (seed >>> 15), 1 | seed) ^ (seed >>> 7)) >>> 0) / 4294967296;
  const idx = lang.tags.map((_, i) => i);
  const pick = [];
  for (let k = 0; k < 4; k++) {
    const j = k + Math.floor(rnd() * (idx.length - k));
    [idx[k], idx[j]] = [idx[j], idx[k]];
    pick.push(lang.tags[idx[k]]);
  }
  return [...new Set([...FIXED_INTL.split(" "), ...pick.map((t) => "#" + t), "#" + extra])].join(" ");
}
