# Mihrab Reels

Makes and posts Quran Reels, Stories and picture posts for the Kunuz Al Mihrab Facebook Page (https://kunuzalmihrab.com), run by GitHub Actions (free on a public repository). Nothing here stores data from the Quran Foundation API; audio and facts are read during a run.

**Working on the code, as a person or an assistant? Start with [AGENTS.md](AGENTS.md) and [STATUS.md](STATUS.md).** They say whether publishing is paused, and why.

**What was published today, what failed and why: [the status page](https://github.com/5aledelaraby/Kunuz-almihrab-reels/tree/reels-state)** (Arabic, Cairo time, made by the runs themselves).

## What it posts each day

Seven Reels a day since 2026-12-25, the owner's number. (It was thirteen posts for a day, after Facebook blocked the Page for 34 posts in 24 hours.) The table of slots in `reels.yml` is what really runs; the scripts know more slots, and any of them can be started by hand.

| In the schedule | From (UTC) | What |
|---|---|---|
| `e1` | 2:00 to 4:00 | A selected well-known passage |
| `am` | 3:00 to 5:00 | Quran Reel |
| `d1` | 4:00 to 6:00 | A dua that is a Quran verse |
| `e2` | 6:00 to 8:00 | A selected well-known passage |
| `f1` | 9:00 to 11:00 | A passage from `FLOWER_PASSAGES` |
| `g1` | 12:00 to 14:00 | English Reel |
| `pm` | 18:00 to 20:00 | Quran Reel |
| `k1 k3`, only in Ramadan | 2:00 and 12:00 | Ramadan Reels, on top of the seven |

Only by hand:

- Reels (`tools/reels-studio/publish-reel.mjs`): `s2 s3 s4 d2 d3 f2 f3 g2 z1 z2 k2 k4`, `y1 y2 y3` (three fixed try-outs), `x1 x2` (audio tests).
- Picture posts (`tools/posts/publish-post.mjs`): `p1 p3 p5` (a Quran passage about a Prophet), `p2` (facts about a surah), `p4` (an ayah and its al-Muyassar explanation), `i1 i2 i3` (the same kinds in 8 other languages, the Quran text stays Arabic).
- Questions and answers (`tools/posts/quiz.mjs`): `q1` complete the ayah, `q2` which surah is this ayah from, `q4` how many ayat does a surah have, `r1` their answers; `q3` tajweed of the day, `r2` its answer; `q5` which reciter do you listen to.
- Text posts that point to a section of the site: `t1..t4`, `w1..w5`.

`p1 q1 q2 q4 r1 w1 i1` were in the schedule until 2026-12-25. Their rows stand in a comment above `TABLE` in `reels.yml`: to bring one back, add its row to the table and raise the number in the test `workflow slots, scripts and table agree`.

Five of the Reels (`e1 d1 f1 g1 pm`) are also published as Page Stories when they are not longer than a minute. Every post carries the Hijri date, the fixed hashtags `#كنوز_المحراب` (and `#KunuzAlMihrab` in other languages) and a rotating set of others (`tools/reels-studio/hijri.mjs`, `tools/posts/langs.mjs`).

Each slot has a start hour that moves by up to two hours from day to day, and stays open for ten hours. Every run of `reels.yml` makes one due slot (`tools/chain/plan.mjs`), never less than 90 minutes after the last post.

**What comes when** (`tools/shared/rotation.mjs`): every slot comes past every passage of its list, no two slots show the same one on one day, and a passage that a Reel showed in the last seven days waits until the others had their turn. Before 2026-12-25 the schedule of that day could only ever reach 30 of the 70 Quran passages and 10 of the 30 duas, the picture post showed the same story on two days in a row, and 23 of the 86 Reels in the log had a passage that was posted a few days before. The answers (`r1`) wait for the questions of the day and leave out a question that did not go out.

## How a Reel looks (2026-12-21)

`tools/reels-studio/cine.mjs` renders every Reel: the ayat phrase by phrase with the recitation, over a theme (mosques, night, sea, flowers, creatures, desert, snow, rain …) taken from the whole footage library. The theme, the text position and the camera move change from Reel to Reel; the pictures always change with a short cross-fade. A text that does not fit above the footer is never published: the next passage is taken.

- Word timing: [quran-align](https://github.com/cpfair/quran-align) by Collin Fair, CC BY 4.0, downloaded during the run. Without matching data an ayah shows whole.
- Optional AI backgrounds: add the secrets `CF_ACCOUNT_ID` and `CF_AI_TOKEN` (Cloudflare Workers AI). A Reel then uses AI pictures, one per scene and each with its own prompt so no picture repeats inside a Reel, up to 10 a Reel, and tops up from the video clips when it has more scenes than that or a picture fails. The free Workers AI allowance is 10,000 neurons per UTC day, about three Reels of ten pictures, so AI is rationed to **three Reels a UTC day, at most one in each eight-hour block** (`tools/shared/budget.mjs`). The count is a ledger in the posting log: a Reel books its ten pictures before it asks for the first one (`tools/shared/ai-quota.mjs book`) and writes down what it really used afterwards (`settle`). So tries that fail, dry runs and killed runs count too, and days are UTC days on every machine. When there is no booking, or Cloudflare refuses a picture, the Reel goes on with video clips by itself, and `backgrounds` in its log entry says how many of each it has and why (for example `{ "ai": 0, "clips": 8, "why": "3 of 3 AI Reels of 2026-12-25 are used" }`). When Cloudflare says the day's allowance is used up, nobody asks again before 00:00 UTC. The manual `AI preview` workflow is not in the ledger. Meta asks for realistic AI media to be labelled.
- The older drawn, flower and tree designs were removed on the owner's request (they are in the git history).

## Running it

- Secret: `FB_PAGE_TOKEN` (a never-expiring token; the Page and its own token are found through `/me/accounts`). Variables: `REELS_MODE` (`publish` posts; `pause` stops everything), optional `REELS_PAGE_ID`.
- Manual run: Actions > Reels > Run workflow, pick a slot and `dry` (renders and checks, posts nothing, keeps the result for a day) or `publish`.
- **Pause everything:** set `REELS_MODE` to `pause` under Settings > Secrets and variables > Actions > Variables (works from a phone browser). It is the first thing the workflow checks, so a paused run renders nothing and never calls Meta, on a schedule or started by hand. Set it back to `publish` to resume; during a Facebook block (code 368) only after facebook.com/account_status shows no restriction, because a try before that can make the block longer (Meta support, 2026-12-25).
- **Remove a reciter** (for example after a copyright claim): delete its id from `config/reciters.json`.
- **Reciters in use:** the ones under `enabled` in `config/reciters.json` (eight EveryAyah reciters; `weights` gives Mishary Alafasy four turns of every eleven). The other names in the file are known to the code but not in the rotation. Left out on purpose: Abdul Basit (Facebook copyright claim), Mujawwad styles (too slow for 90 s), Husary Muallim, Warsh (different reading, text would not match), translations and recordings under 64 kbps. If a dropout is heard in a Reel, take the reciter out: the slot and the reciter are in the log.
- **Add or change content:** edit `tools/shared/content.mjs` (lists of passages and Prophet stories). `npm test` checks that every ayah exists in the Tanzil file, that every Prophet has a name in every language and that every scheduled slot reaches the whole list.
- Checks: `npm test` runs on every push (`check.yml`). `health.yml` runs daily; when the token stops working, nothing was published in 26 hours, or most attempts failed, it says so on Telegram with the reason and what to do, and fails. A pause or a Facebook limit is not reported as a fault. `watchdog.yml` keeps the posting chain alive (see below).

## Rules this project keeps

- Quran text only from the Tanzil file, never changed (the stray spaces of the dataset are the only thing ignored). Nothing about religion is written by the code except short question hooks and fixed labels; Quran meanings are never machine-translated.
- Reels pass a quality gate before any upload (9:16, fps, length, H.264 yuv420p, AAC 48 kHz, loudness and true peak). A failed passage is skipped and the next one tried (up to 6 times). When the word timing of the provider does not match the text, the verse's own verified start and end are used and the whole verse shows at once.
- No metrics are invented. A Story or post failure is logged and never stops the Reels.

## Rights (open items, decided by the owner)

- Quran text: Tanzil (CC BY 3.0). **Credits (2026-12-20):** Quran Foundation's written reply says video use is allowed on condition that the video or its caption credits Quran Foundation and names the reciter, so Reel captions carry the line "القارئ: … / بيانات القرآن مقدّمة من Quran Foundation" (the video itself has no credit text). No picture or video names a source, and no caption names Tanzil or Quran.com, at the owner's request (`tests/credits.test.mjs` makes every kind of post in every language and checks it; until 2026-12-25 the surah-facts picture carried a source line and the captions of `i1..i3` named Tanzil or Quran.com). Open item: CC BY 3.0 asks for attribution and Quran Foundation's developer terms ask for credit on videos: if either rights holder objects, put the lines back in the captions (`tools/reels-studio/publish-reel.mjs`, `tools/posts/publish-post.mjs`).
- Audio and surah facts: Quran Foundation, credited in the caption (above). Quran Foundation's written reply of 2026-12-20 (above) allows it; the reply itself is with the owner, not in this repository. Facebook can still mute a Reel when a recording's rights holder claims it; remove that reciter (see above).
- Al-Tafsir al-Muyassar (King Fahd Complex): re-use terms are **not verified**. Used at the owner's decision on 2026-12-19 (only in `p4`, which is not in the schedule), read from AlQuran.cloud during the run and named in the caption; to be cleared with the rights holder.
- Languages: no Quran translation is used because translations have their own rights holders. If a licensed one is found, it can be added in `langs.mjs`.

## EveryAyah reciters (2026-12-20)

- `everyayah.com` is operated by Quran Foundation, so its per-ayah recordings are used as an extra reciter source. A reciter is written `ea:<folder>` in `config/reciters.json` (for example `ea:Minshawy_Murattal_128kbps`), with its Arabic name in `names`.
- Word timing comes from quran-align where it has the recitation; otherwise the ayah shows whole. Each ayah file is downloaded for the run only, trimmed of silence at both ends and joined; nothing is stored in the repository.
- An offline scan of 32 EveryAyah reciters (40 ayat each) found no digital silence inside any file. Slot `x2` makes a test Reel of the reciters in `test_everyayah`.
- Caption: reciter name and «بيانات القرآن مقدّمة من Quran Foundation». Quran Foundation advised checking each recording's licence with its rights holder.

## Known limits

- The Hijri date uses the Umm al-Qura calendar and can differ by a day from local moon sighting.
- Quran Foundation word timing often does not match the text word for word; those verses appear as a whole.
- Stories need a fresh upload of the video; if Facebook refuses it, only the log shows it.

## Frame (all Reels)

Facebook covers the top ~270 px and the bottom third of a Reel with its own buttons and caption, so the passage stays above y ~1450 and the footer sits at y 1500: the site address (`kunuzalmihrab.com`), the page name (كنوز المحراب) and the small designer credit. Under the ayah there is one small line naming the surah and the ayah (`سورة الأعلى · الآية ٢`, and `Surah Al-A'la · Ayah 2` on the English Reels), in Arabic-Indic digits on the Arabic Reels. The wording lives in `tools/reels-studio/labels.mjs`. That line never wraps: it shrinks to fit, down to 20 px. A long ayah grows the card downwards and, if it still needs room, the card starts higher, but the card never reaches past y 1440 so it can never touch the footer at y 1500. A blue Facebook mark was drawn next to the page name until 2026-12-23; the owner asked for it to be removed, so no platform mark is burned into a Reel (`tests/content.test.mjs` keeps it out).

## English Reels (2026-12-20)

- Slot `g1` (from about 12:00 UTC; `g2` by hand): the audio is the Saheeh International translation read by Ibrahim Walk (EveryAyah, `config/reciters.json` > `english`), the Arabic ayah stays on screen as written in the Tanzil file, and the English text sits under it. Caption and hashtags are in English.
- The English text and the English surah name are fetched from the Quran Foundation API during the run (`translation_id` 20) and are never stored in the repository. Footnote marks are removed; the words are the translator's own.
- The text must fit the frame (the font shrinks to a floor); a passage whose Arabic or English text still does not fit, or any failed check, moves on to the next passage like every other Reel.
- Caption credit: «English translation (Saheeh International) read by Ibrahim Walk» and «Quran data provided by Quran Foundation». The translation has its own rights holder; remove the translator name from the caption or the slot from the schedule if a platform or the rights holder objects. The posts in other languages (i1..i3) still use no translation.

## Try-out Reels y1..y3 (2026-12-20)

By hand only: y1 Fussilat 41:30-31 (Alafasy), y2 Al-Kahf 18:46 (Maher Al-Muaiqly), y3 Qaf 50:16 (Husary). Normal Reels with the usual caption, for trying different sheikhs on Facebook. Defined in `FIXED` in `publish-reel.mjs`.

## Interactive posts q1..q5, r1, r2 (2026-12-20)

Everything is computed from the day number, so a question and its answer always match. `r1` answers `q1 q2 q4`, `r2` answers `q3`; an answer is only due after its questions.
- Quran text is the Tanzil file, verbatim. The only change on a card is the hidden last words in `q1` and colour on letters in `r2`.
- Surah names come from `data/surah-names.json`; the ayah counts are counted from the Tanzil file. `q2` only asks about an ayah whose words are in one surah alone.
- Tajweed (`q3`, `r2`): the Quran Foundation endpoint `verses/uthmani_tajweed` is read during the run (not stored) and only tells which letters carry which rule. The Tanzil text and the markup are compared character by character and the ayah is skipped when they differ, so the drawn text is never the markup's text. The rule names (`TAJWEED_RULES` in `quiz.mjs`) are names only: no definition or explanation is written. The caption carries the Quran Foundation credit line. **The rule names and the choice of the QF classes should be reviewed by a scholar before relying on them.**
- `q5` uses the Arabic reciter names of `config/reciters.json`.
- Nothing is read from the comments, and the posts never tell people to comment, vote, tag or share: Meta demotes such "engagement bait" (and, when it is repeated, the whole Page). The posts only ask a question; the evening post gives the answers.
- Not in the schedule since 2026-12-25. In `TABLE` in `.github/workflows/reels.yml` a row like `q1:4:27` means name, first hour UTC, index.

## Ramadan

`tools/chain/plan.mjs` asks Node for the Hijri month (Umm al-Qura, Riyadh time). When it is 9 (Ramadan 1448 starts about 8-9 February 2027) the slots of `RAMADAN_TABLE` in `reels.yml` join the table: `k1` (from 2:00 UTC, before dawn) and `k3` (from 12:00 UTC, before iftar, about 15:00-15:30 UTC in Mecca and Cairo in winter). The seven Reels of every day stay, so a day of Ramadan has nine. The captions say «رمضان كريم 🌙» and the hashtags add #Ramadan in that month.

## The lists of passages

`tools/shared/content.mjs` names surah:ayah ranges only: the text is always taken from the Tanzil file, and a test checks that every listed ayah exists there. Passages too long for the 90 second limit with a slow reciter are measured before the render and stepped over.

## Text posts that point to the site, w1..w5

By hand since 2026-12-25, Arabic only: a link to one section of kunuzalmihrab.com taken from `data/site-sections.json` (name of the section and the site's own tagline), in one of four wordings. Every section comes in turn. To add a section, add it to that file with its labels in every language.

## The chain, and what keeps it alive (2026-12-25)

GitHub's clock fires only every few hours on this repository, so the runs start each other. A slot whose hour has passed (within ten hours) and that is not in the log is due; each run makes one.

1. **Every publishing run puts the next one in the queue as its very first step** (`tools/chain/handoff.mjs`), whatever started it: the chain, the clock, or you by hand with any slot. From then on it does not matter what happens to the run: when it ends, fails or loses its machine, GitHub starts the waiting one. A job at the end (`next`) only holds the queue for 8-14 minutes (about 40 after a failed run) and queues the next run if the first step could not.
2. **Publishing runs stand in one queue** and nobody is thrown out of it (`queue: max`). **Dry runs are outside the queue**: they run beside the chain and cannot hold it up. Until 2026-12-24 a dry run waiting behind the chain ended it (23 December, 09:54 to 10:45 UTC).
3. **The watchdog** (`watchdog.yml`, `tools/chain/watchdog.mjs`) is the last line of defence. It looks on GitHub's clock (every few hours) and after every run that a person or the clock started. It starts the chain again only when it has really stopped, cancels a run that is stuck, and sends one Telegram message about it.

What the watchdog tells apart:

| It sees | It is | It does |
|---|---|---|
| `REELS_MODE` is not `publish`, or the workflow is switched off | paused on purpose | nothing |
| the last posts were refused with code 368 or a throttling code | limited by Facebook | nothing; the chain stays quiet by itself (below) |
| no run is alive and none is waiting | stalled | starts it again |

## Every post at most once (2026-12-25)

Making a post and publishing it are two programs. `publish-reel.mjs` and `publish-post.mjs` only make it (`out/<slot>/post.json` and the picture or video); they never see the Page's token. `tools/publish/publish.mjs` is the only thing that posts, and a dry run leaves it out.

Facebook has no "only once" for a post, and a run can be killed between "it is public" and "it is written down". So every step is written in the log before it is taken (`tools/publish/once.mjs`): `claimed`, then `publishing`, then the request goes out, then `finished` and `published`. A run that finds a post left at `publishing` or later does not post it: it asks Facebook what became of it. Public: the log is corrected. Certainly not public: the slot is free again. Nobody can tell: the slot stays taken, because one post less is a small loss and the same Reel twice is not.

- The log on `reels-state` is changed with one atomic step (`tools/shared/state.mjs`), so two runs at the same moment cannot both take a slot or erase each other's entry. When the log cannot be read or saved, nothing is posted.
- Before posting, the Page's own posts of the last day are compared with the text, so even a lost log does not lead to a second post.
- A Reel that Facebook has not confirmed within five minutes stays `finished` and is confirmed by a later run. Until 2026-12-24 such a Reel could be posted again.
- `tests/publish-once.test.mjs` runs the real commands against a stand-in for Facebook, kills them at the worst moments, runs them again and at the same time, and counts the posts.

## Quiet time after a Facebook limit

`tools/chain/limits.mjs`: after code 368 nothing is tried for 6 hours, after a second refusal in a row 12, then 24. For the throttling codes (4, 17, 32, 341, 613, 80001) it is 1, 2, 4 and 8 hours. One post that goes through ends it. A slot chosen by hand is not held back by these hours, so during a block `REELS_MODE` stays at `pause` and nothing is started by hand: Meta support told the owner on 2026-12-25 that a try before the block ends can start its period again.

Manual catch-up: Actions > Reels > Run workflow > slot `auto`, mode `publish` makes one missed slot. `tests/chain.test.mjs` plays days of the chain on a model of GitHub's queue, with runs by hand at random moments and with GitHub failing.

## The status page and the messages (2026-12-25)

The `README.md` on the branch `reels-state` is the one place that says what happened: a first line (working, paused by the owner, or limited by Facebook and until when), today's posts with their link or the reason they failed, what is left today, the AI pictures used, yesterday, and a count for each day of the last week.

- `tools/status/page.mjs` draws it from the log. `tools/shared/state.mjs` saves it in the same commit as the log, so the two cannot disagree. If the page cannot be drawn, the log is saved without it.
- A post that could not even be made (no picture, no passage passed the quality gate) is written in the log too (`tools/status/note.mjs`, `stage: "make"`), with the last error of the maker. It is tried again like any other, up to three times, and it does not make the other posts wait.
- The watchdog writes on it every time it looks, so a pause shows there within a few hours.
- The page is public. It holds slots, times, links to public posts and error texts cleaned of links and long codes; nothing about the owner.

Telegram: a failed run sends one message with the post, the reason and the two links (`tools/status/tell.mjs`). The watchdog and the health check use the same bot (`tools/shared/telegram.mjs`). It needs the repository secrets TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID; without them nothing is sent.

## The clips

- `config/footage.json` is the registry: one record per clip (source page, direct file, licence, date checked), 676 clips of nature, water, sky, animals, mosques and night skies. All are under the Mixkit Stock Video Free License (commercial use allowed, attribution not required; text read 2026-12-20). Most are 2160p; 29 are 720p, the largest size Mixkit has for them.
- The clips are not stored in this repository. They are downloaded from Mixkit while a Reel is rendered and deleted afterwards. Do not add video files to the repository.
- Landscape clips are cropped to 9:16 from the centre.
- To add a clip: add its record to the registry (the test `footage registry` checks the fields). To remove one: delete its record.
- Pixabay is optional and off: only with the secret `PIXABAY_API_KEY` one Reel in three starts with one of its clips. Pexels is not used.
