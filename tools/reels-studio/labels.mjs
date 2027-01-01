// Everything that is drawn over the pictures of a Reel: the logo, the ayah, the reference under it, and the footer.
// Pure string builders, their style and the geometry they share with cine.mjs, so tests/content.test.mjs can pin them
// without rendering anything.
import path from "node:path";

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
  const ref = passageRef(lang, name, ayah, ayah).replace(" · ", ` <span class="gem"></span> `);
  return `<div class="sh"></div><div class="box"><div class="v"><span class="br">﴿</span>${esc(text)}<span class="br">﴾</span></div>${en ? `<div class="en">${esc(en)}</div>` : ""}<div class="n">${ref}</div></div>`;
}

// The owner's logo of 2026-12-26 (the carved mihrab on an open mushaf, with the jewel) beside the drawn name, at the top
// of the frame for the whole Reel. An English Reel carries the English name. The files are in assets/brand.
const asset = (f) => "file://" + path.resolve(import.meta.dirname, "../../assets/brand", f);
export function brand(lang = "ar") {
  const name = lang === "en" ? ["name-en.svg", "Kunuz Al Mihrab"] : ["name-ar.svg", "كنوز المحراب"];
  return `<div class="brand${lang === "en" ? " latin" : ""}"><img class="mark" src="${asset("mark.webp")}" alt=""><img class="name" src="${asset(name[0])}" alt="${name[1]}"></div>`;
}

// The footer, also there for the whole Reel: the site address and the designer credit.
// The blue Facebook mark was drawn here until 2026-12-23 and is not coming back.
export function footer() {
  return `<div class="f"><div class="site">kunuzalmihrab.com</div><div class="by">Designed by KHALED ELARABY</div></div>`;
}

// What lies between the pictures and the ayah: a soft emerald shade at both ends, so the white logo and address can be
// read on snow and clouds too, then the logo and the footer.
export function frame(lang = "ar") {
  return `<div class="shade"></div>${brand(lang)}${footer()}`;
}

// The style of all of it. `top` is where this Reel's card starts, `en` an English Reel, `fonts` the three font files.
export function frameCss({ top, en, fonts }) {
  return `@font-face{font-family:Q;src:url(${fonts.quran})}
@font-face{font-family:P;src:url(${fonts.arabic})}
@font-face{font-family:I;src:url(${fonts.latin})}
html,body{margin:0;width:1080px;height:1920px;overflow:hidden}body{position:relative;color:#fff}
.shade{position:absolute;inset:0;background:linear-gradient(rgba(${NIGHT},.2),rgba(${NIGHT},.28) 330px,rgba(${NIGHT},0) 560px,rgba(${NIGHT},0) 1380px,rgba(${NIGHT},.3) 1540px,rgba(${NIGHT},.24) 1700px,rgba(${NIGHT},.24))}
.brand{position:absolute;left:0;width:1080px;top:${BRAND_TOP}px;height:${BRAND_HEIGHT}px;display:flex;align-items:center;justify-content:center;gap:26px;direction:rtl;filter:drop-shadow(0 2px 5px rgba(0,0,0,.55)) drop-shadow(0 4px 18px rgba(${NIGHT},.6))}
.brand.latin{direction:ltr}.brand .mark{height:${BRAND_HEIGHT}px}.brand .name{height:72px}.brand.latin .name{height:46px}
.sh{position:absolute;left:-120px;width:1320px;top:${top - 40}px;height:${en ? 900 : 560}px;background:radial-gradient(closest-side,rgba(${NIGHT},.62),rgba(${NIGHT},0))}
.box{position:absolute;left:70px;width:940px;top:${top}px;min-height:${CARD_MIN_HEIGHT}px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;
text-shadow:0 0 6px rgba(0,0,0,.95),0 2px 10px rgba(0,0,0,.95),0 0 30px rgba(0,0,0,.8)}
.v{font-family:Q;line-height:2.1;max-width:940px;-webkit-text-stroke:1px #fff}.br{color:${GOLD};-webkit-text-stroke-color:${GOLD}}
.n{font-family:P,I,sans-serif;font-size:30px;opacity:.92;margin-top:14px}
.gem{display:inline-block;width:.42em;height:.42em;margin:0 .32em;vertical-align:.16em;background:${GOLD};transform:rotate(45deg);border-radius:2px;box-shadow:0 0 6px rgba(0,0,0,.8)}
.en{font-family:I,sans-serif;font-size:42px;line-height:1.4;direction:ltr;margin-top:30px}
.f{position:absolute;left:0;width:1080px;top:${FOOTER_TOP}px;display:flex;flex-direction:column;align-items:center;gap:14px;direction:ltr;font-family:I,sans-serif;text-shadow:0 1px 4px rgba(0,0,0,.85),0 2px 14px rgba(0,0,0,.7)}
.site{font-size:38px;font-weight:600;letter-spacing:.5px}.by{font-size:19px;letter-spacing:1.5px;opacity:.85}`;
}

// ---- the brand's colours (docs/BRAND_GUIDELINES.md in the site's repository) ----
const NIGHT = "4,51,46";  // the dark emerald, as r,g,b
const GOLD = "#FFC84A";   // the jewel

// ---- geometry, in px of the 1080x1920 frame (cine.mjs enforces it) ----
export const BRAND_TOP = 272;          // under Facebook's top overlay (~270 px)
export const BRAND_HEIGHT = 136;
export const FOOTER_TOP = 1500;        // the footer's first line
export const CARD_BOTTOM_LIMIT = 1440; // the card never reaches further down than this, so it cannot touch the footer
export const CARD_MIN_HEIGHT = 480;    // the card's box: short ayat keep the height and position they always had
export const CARD_MIN_TOP = 460;       // a long ayah may start higher, but never reaches the logo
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
    v.innerHTML = w.map((x, i) => (i === 0 || i === w.length - 1 ? `<span style="white-space:nowrap">${x.replace(/[﴿﴾]/g, '<span class="br">$&</span>')}</span>` : x)).join(" ");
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
