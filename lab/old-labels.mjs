// The small text burned into a Reel: the reference line under the ayah, and the footer.
// Pure string builders and the geometry they share with cine.mjs, so tests/content.test.mjs can pin both without
// rendering anything.

// Arabic-Indic digits, as the rest of the Arabic on-screen text uses.
export const AD = (x) => String(x).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);

export const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");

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

// One phrase of the passage: the ayah text, its English translation on the English Reels, and the reference line
// under it. Owner's choice, 2026-12-23: the reference sits under the ayah, not in the footer.
export function ayahCard({ lang, text, en, ayah, name }) {
  return `<div class="sh"></div><div class="box"><div class="v">﴿${esc(text)}﴾</div>${en ? `<div class="en">${esc(en)}</div>` : ""}<div class="n">${passageRef(lang, name, ayah, ayah)}</div></div>`;
}

// The footer that stays on screen for the whole Reel: the site address, the page name and the designer credit.
// The blue Facebook mark was drawn here until 2026-12-23 and is not coming back.
export function footer() {
  return `<div class="f"><div style="direction:ltr;font-size:36px">kunuzalmihrab.com</div><div style="font-size:28px">كنوز المحراب</div><div style="direction:ltr;font-size:19px;letter-spacing:1.5px;opacity:.7">Designed by KHALED ELARABY</div></div>`;
}

// ---- geometry of the card, in px of the 1080x1920 frame (cine.mjs enforces it) ----
export const FOOTER_TOP = 1500;        // the footer's first line
export const CARD_BOTTOM_LIMIT = 1440; // the card never reaches further down than this, so it cannot touch the footer
export const CARD_MIN_HEIGHT = 480;    // the card's box: short ayat keep the height and position they always had
export const CARD_MIN_TOP = 300;       // a long ayah may start higher, but never under Facebook's top overlay (~270 px)
export const REF_FONT_START = 30;      // the reference line, the same size as the ayah number it replaced
export const REF_FONT_FLOOR = 20;      // it shrinks to fit one line, and never below this

// Fits one card into the frame. Runs inside the page (cine.mjs passes it to page.evaluate, so it may only use its
// arguments and the DOM), which keeps the render and any preview of it on exactly the same geometry.
// Returns the numbers the caller logs: how far the text still overflows, the sizes it settled on, where the card sits.
export function fitCard({ en, start, bottom, minHeight, minTop, refStart, refFloor }) {
  const b = document.querySelector(".box"), v = document.querySelector(".v"), e = document.querySelector(".en");
  const ref = document.querySelector(".n"), sh = document.querySelector(".sh");
  if (!v) return null;
  let s = en ? 62 : 74, es = 42;
  v.style.fontSize = s + "px";
  // one line when it fits; otherwise balanced lines, with each bracket kept on the line of its word
  v.style.whiteSpace = "nowrap";
  v.style.width = "max-content";
  v.style.maxWidth = "none";
  while (v.offsetWidth > 940 && s > 56) v.style.fontSize = (s -= 2) + "px";
  if (v.offsetWidth > 940) {
    v.style.width = "auto";
    v.style.whiteSpace = "normal";
    v.style.textWrap = "balance";
    v.style.maxWidth = "940px";
    const w = v.textContent.split(" ");
    v.innerHTML = w.map((x, i) => (i === 0 || i === w.length - 1 ? `<span style="white-space:nowrap">${x}</span>` : x)).join(" ");
  }
  // The reference is one line, always: it shrinks to fit the card's width and stops at a readable floor.
  let rs = refStart;
  if (ref) {
    ref.style.whiteSpace = "nowrap";
    ref.style.width = "max-content";
    ref.style.maxWidth = "none";
    ref.style.fontSize = rs + "px";
    while (ref.offsetWidth > 940 && rs > refFloor) ref.style.fontSize = (rs -= 1) + "px";
  }
  // The card keeps the height it always had for a short ayah, grows downwards for a long one, and never goes past
  // `bottom` (CARD_BOTTOM_LIMIT, above the footer). If even the smallest readable size does not fit there, it starts
  // higher instead of running into the footer, but never above `minTop`.
  b.style.minHeight = minHeight + "px";
  let top = start;
  for (let pass = 0; pass < 6; pass++) {
    b.style.top = top + "px";
    b.style.maxHeight = (bottom - top) + "px";
    while (b.scrollHeight > b.clientHeight && s > 34) { v.style.fontSize = (s -= 2) + "px"; if (e && es > 28) e.style.fontSize = (es -= 2) + "px"; }
    if (b.scrollHeight <= b.clientHeight || top <= minTop) break;
    top = Math.max(minTop, top - 120);
  }
  if (sh) { sh.style.top = (top - 40) + "px"; sh.style.height = (b.offsetHeight + 120) + "px"; }
  return { over: Math.max(0, b.scrollHeight - b.clientHeight), font: s, refFont: rs, refWidth: ref ? ref.offsetWidth : 0, top, height: b.offsetHeight };
}
