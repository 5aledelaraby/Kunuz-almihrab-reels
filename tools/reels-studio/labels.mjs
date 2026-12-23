// The small text burned into a Reel: the line under the ayah and the footer.
// Pure string builders, so tests/content.test.mjs can pin the exact wording without rendering anything.

// Arabic-Indic digits, as the rest of the Arabic on-screen text uses.
export const AD = (x) => String(x).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);

export const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");

// Two layouts the owner is choosing between (2026-12-23). "under" is the default until he picks:
//   under  the reference (surah name + ayah number) sits under the ayah, in place of the bare ayah number
//   footer the bare ayah number stays under the ayah and the passage's reference goes in the footer
export const REF_MODES = ["under", "footer"];

// "الآية ٢" / "Ayah 2" — the line that has always sat under the ayah.
export function ayahNumber(lang, ayah) {
  return lang === "en" ? `Ayah ${ayah}` : `الآية ${AD(ayah)}`;
}

// "سورة الأعلى · الآية ٢" / "سورة الأعلى · الآيات ١–٢" and the English wording. An empty name (a surah with no
// name in data/surah-names.json) drops the surah part rather than showing a broken line.
export function passageRef(lang, name, from, to) {
  if (lang === "en") {
    const ayat = from === to ? `Ayah ${from}` : `Ayat ${from}–${to}`;
    return name ? `Surah ${name} · ${ayat}` : ayat;
  }
  const ayat = from === to ? `الآية ${AD(from)}` : `الآيات ${AD(from)}–${AD(to)}`;
  return name ? `سورة ${name} · ${ayat}` : ayat;
}

// One phrase of the passage: the ayah text, its English translation on the English Reels, and the line under it.
export function ayahCard({ lang, mode, text, en, ayah, name }) {
  const line = mode === "footer" ? ayahNumber(lang, ayah) : passageRef(lang, name, ayah, ayah);
  return `<div class="sh"></div><div class="box"><div class="v">﴿${esc(text)}﴾</div>${en ? `<div class="en">${esc(en)}</div>` : ""}<div class="n">${line}</div></div>`;
}

// The footer that stays on screen for the whole Reel: the site address, the page name and the designer credit.
// The blue Facebook mark was drawn here until 2026-12-23 and is not coming back; in the "footer" layout the passage
// reference joins the footer as its first, smallest line.
export function footer({ lang, mode, name, from, to }) {
  const ref = mode === "footer"
    ? `<div style="direction:${lang === "en" ? "ltr" : "rtl"};font-size:26px;opacity:.8">${passageRef(lang, name, from, to)}</div>`
    : "";
  return `<div class="f">${ref}<div style="direction:ltr;font-size:36px">kunuzalmihrab.com</div><div style="font-size:28px">كنوز المحراب</div><div style="direction:ltr;font-size:19px;letter-spacing:1.5px;opacity:.7">Designed by KHALED ELARABY</div></div>`;
}
