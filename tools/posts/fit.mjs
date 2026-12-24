// Makes the words of a picture post fit, whatever the language and the length. It runs inside the page (page.evaluate), so
// it may only use the DOM. A post that already fits is not touched: every size and place stays as the stylesheet has it.
// Until 2026-12-25 a long title in French, Spanish, Turkish or Malay ran into the line under it, and a long explanation
// ran into the band at the bottom.
/** Returns the names of the parts that still run into each other: empty when the picture is good. */
export function fitPost() {
  const part = (sel) => { const e = document.querySelector(sel); return e?.textContent.trim() ? e : null; };
  const [title, hook, body, tafsir, foot, band] = [".top", ".hook", ".body", ".taf", ".foot", ".band"].map(part);
  const px = (e) => parseFloat(getComputedStyle(e).fontSize);
  const box = (e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); };
  const shrink = (e, floor, tooBig) => { while (tooBig() && px(e) > floor) e.style.fontSize = px(e) - 2 + "px"; };

  // the title: one line, a little smaller when needed, and two lines when even that is not enough
  title.style.textWrap = "balance";
  title.style.boxSizing = "border-box";
  title.style.padding = "0 50px";
  shrink(title, 44, () => box(title).height > px(title) * 2);
  hook.style.top = Math.max(hook.offsetTop, box(title).bottom + 14) + "px";
  // the Quran text keeps its box; the box only starts lower when the lines above it need the room
  const bottom = body.offsetTop + body.offsetHeight;
  body.style.top = Math.max(body.offsetTop, box(hook).bottom + 16) + "px";
  body.style.height = bottom - body.offsetTop + "px";
  shrink(body, 34, () => box(body.firstElementChild).height > body.offsetHeight);
  if (tafsir) shrink(tafsir, 26, () => box(tafsir).bottom > (foot ?? band).offsetTop - 24);

  const parts = [["title", title], ["hook", hook], ["body", body.firstElementChild], ["tafsir", tafsir], ["foot", foot], ["band", band]].filter(([, e]) => e);
  return parts.slice(1).flatMap(([name, e], i) => (box(e).top < box(parts[i][1]).bottom - 6 ? [`${parts[i][0]}/${name}`] : []));
}
