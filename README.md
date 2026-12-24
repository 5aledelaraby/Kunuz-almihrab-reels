# Mihrab Reels

Makes and posts Quran Reels, Stories and picture posts for the Kunuz Al Mihrab Facebook Page (https://kunuzalmihrab.com), run by GitHub Actions (free on a public repository). Nothing here stores data from the Quran Foundation API; audio and facts are read during a run.

**What was published today, what failed and why: [the status page](https://github.com/5aledelaraby/Kunuz-almihrab-reels/tree/reels-state)** (Arabic, Cairo time, made by the runs themselves).

## What it posts each day

| Slots | What | Script |
|---|---|---|
| `am s2 s3 s4 pm` | Quran Reels (reciter, template and passage rotate) | `tools/reels-studio/publish-reel.mjs` |
| `d1..d3` | Reels of duas that are Quran verses | same |
| `e1 e2` | Reels of selected well-known passages | same |
| `k1 k2 k3 k4` | **Ramadan Reels**, only while the Hijri month (Umm al-Qura) is Ramadan: pre-dawn meal, morning, before iftar, after iftar. Passages from `RAMADAN_PASSAGES` (fasting, the night prayer, giving, Laylat al-Qadr). Dispatch any day to try them | same |
| `z1 z2`, `f1..f3` | Reels of the passages in `FLOWER_PASSAGES` | same |
| `p1 p3 p5` | Picture posts: a Quran passage about a Prophet | `tools/posts/publish-post.mjs` |
| `p2` | Picture post: facts about a surah | same |
| `p4` | Picture post: an ayah and its al-Muyassar explanation | same |
| `i1 i2 i3` | The same kinds in 8 other languages (Quran text stays Arabic); each slot once a week | same, texts in `tools/posts/langs.mjs` |
| `q1` `q2` `q3` `q4` | Interactive picture posts: complete the ayah (last words hidden) / which surah is this ayah from / tajweed of the day (find the rule in the ayah) / how many ayat does a surah have | same, `tools/posts/quiz.mjs` |
| `q5` | Reciter question (three of the enabled reciters: which one do you listen to?); every second day | same |
| `r1` `r2` | The answers, in the evening: r1 answers q1, q2 and q4, r2 shows the tajweed answer with the letters of the rule coloured | same |
| `t1 t2` / `t3 t4` | Text posts pointing to a section of the site, in Arabic / in another language (once a week each) | same |

Five of the Reels (`am d2 f2 s4 d3`) are also published as Page video Stories. Every post carries the Hijri date, the fixed hashtags `#كنوز_المحراب` (and `#KunuzAlMihrab` in other languages) and a rotating set of others (`tools/reels-studio/hijri.mjs`, `tools/posts/langs.mjs`).

Each slot has a 3-hour window; the hour inside it changes daily. Every run of `.github/workflows/reels.yml` makes at most one due slot (`tools/chain/plan.mjs`). A slot already posted that day is skipped (log on the orphan branch `reels-state`). The table of slots in `reels.yml` is what really runs each day (thirteen posts since 2026-12-24); the list above describes every slot the scripts know.

## How a Reel looks (2026-12-21)

`tools/reels-studio/cine.mjs` renders every Reel: the ayat phrase by phrase with the recitation, over a theme (mosques, night, sea, flowers, creatures, desert, snow, rain …) taken from the whole footage library, with the transition, text position and camera move changing from Reel to Reel.

- Word timing: [quran-align](https://github.com/cpfair/quran-align) by Collin Fair, CC BY 4.0, downloaded during the run. Without matching data an ayah shows whole.
- Optional AI backgrounds: add the secrets `CF_ACCOUNT_ID` and `CF_AI_TOKEN` (Cloudflare Workers AI). A Reel then uses AI pictures, one per scene and each with its own prompt so no picture repeats inside a Reel, up to 10 a Reel, and tops up from the video clips when it has more scenes than that or a picture fails. The free Workers AI allowance is 10,000 neurons per UTC day, about three Reels of ten pictures, so AI is rationed to **three Reels a UTC day, at most one in each eight-hour block** (`tools/shared/budget.mjs`). The count is a ledger in the posting log: a Reel books its ten pictures before it asks for the first one (`tools/shared/ai-quota.mjs book`) and writes down what it really used afterwards (`settle`). So tries that fail, dry runs and killed runs count too, and days are UTC days on every machine. When there is no booking, or Cloudflare refuses a picture, the Reel goes on with video clips by itself, and `backgrounds` in its log entry says how many of each it has and why (for example `{ "ai": 0, "clips": 8, "why": "3 of 3 AI Reels of 2026-12-25 are used" }`). When Cloudflare says the day's allowance is used up, nobody asks again before 00:00 UTC. The manual `AI preview` workflow is not in the ledger. Meta asks for realistic AI media to be labelled.
- The older drawn, flower and tree designs were removed on the owner's request (they are in the git history).

## Running it

- Secret: `FB_PAGE_TOKEN` (a never-expiring token; the Page and its own token are found through `/me/accounts`). Variables: `REELS_MODE` (`publish` posts; `pause` stops everything), optional `REELS_PAGE_ID`.
- Manual run: Actions > Reels > Run workflow, pick a slot and `dry` (renders and checks, posts nothing, keeps the result for a day) or `publish`.
- **Pause everything:** set `REELS_MODE` to `pause` under Settings > Secrets and variables > Actions > Variables (works from a phone browser). It is the first thing the workflow checks, so a paused run renders nothing and never calls Meta, on a schedule or started by hand; set it back to `publish` to resume.
- **Remove a reciter** (for example after a copyright claim): delete its id from `config/reciters.json`.
- **Reciters in use (2026-12-20): EveryAyah only, 32 reciters.** Earlier Reels with Quran Foundation reciters 7, 3 and 161 had a ~0.8 s dropout on the owner's phone, but the files are clean and the diagnostic Reels x1 (Quran Foundation reciters) and x2 (EveryAyah reciters) both played without a dropout, so the cause is still unknown. On the owner's decision every Reel and Story uses the reciters in `config/reciters.json`, and Mishary Alafasy has weight 15 so he is about a third of the rotation. Left out on purpose: Abdul Basit (Facebook copyright claim), Mujawwad styles (too slow for 90 s), Husary Muallim, Warsh (different reading, text would not match), translations and recordings under 64 kbps. If a dropout comes back, note the slot and reciter from the run log and remove that reciter.
- **Add or change content:** edit `tools/shared/content.mjs` (lists of passages and Prophet stories). `npm test` checks that every ayah exists in the Tanzil file and that every Prophet has a name in every language.
- Checks: `npm test` runs on every push (`check.yml`). `health.yml` runs daily; when the token stops working, nothing was published in 26 hours, or most attempts failed, it says so on Telegram with the reason and what to do, and fails. A pause or a Facebook limit is not reported as a fault. `watchdog.yml` keeps the posting chain alive (see below).

## Rules this project keeps

- Quran text only from the Tanzil file, never changed (the stray spaces of the dataset are the only thing ignored). Nothing about religion is written by the code except short question hooks and fixed labels; Quran meanings are never machine-translated.
- Reels pass a quality gate before any upload (9:16, fps, length, H.264 yuv420p, AAC 48 kHz, loudness and true peak). A failed passage is skipped and the next one tried (up to 6 times). When the word timing of the provider does not match the text, the verse's own verified start and end are used and the whole verse shows at once.
- No metrics are invented. A Story or post failure is logged and never stops the Reels.

## Rights (open items, decided by the owner)

- Quran text: Tanzil (CC BY 3.0). **Credits (2026-12-20):** Quran Foundation's written reply says video use is allowed on condition that the video or its caption credits Quran Foundation and names the reciter, so Reel captions carry the line "القارئ: … / بيانات القرآن مقدّمة من Quran Foundation" (the video itself has no credit text). No picture or video names a source, and no caption names Tanzil or Quran.com, at the owner's request (`tests/credits.test.mjs` makes every kind of post in every language and checks it; until 2026-12-25 the surah-facts picture carried a source line and the captions of `i1..i3` named Tanzil or Quran.com) (open item: CC BY 3.0 asks for attribution). CC BY 3.0 asks for attribution and Quran Foundation's developer terms ask for credit on videos: if either rights holder objects, put the lines back (`tools/reels-studio/publish-reel.mjs`, `tools/posts/publish-post.mjs`, and the reciter line in `demo-templates.mjs`).
- Audio and surah facts: Quran Foundation (not credited in captions at the moment, see above). The owner states Quran Foundation approved the use; no written text is on file. Facebook can still mute a Reel when a recording's rights holder claims it; remove that reciter (see above).
- Al-Tafsir al-Muyassar (King Fahd Complex): re-use terms are **not verified**. Used at the owner's decision on 2026-12-19, read from AlQuran.cloud during the run and credited in the caption; to be cleared with the rights holder.
- Languages: no Quran translation is used because translations have their own rights holders. If a licensed one is found, it can be added in `langs.mjs`.

## EveryAyah reciters (2026-12-20)

- `everyayah.com` is operated by Quran Foundation, so its per-ayah recordings are used as an extra reciter source. A reciter is written `ea:<folder>` in `config/reciters.json` (for example `ea:Minshawy_Murattal_128kbps`), with its Arabic name in `names`.
- EveryAyah has no word timing, so these Reels show each ayah as a whole (the flower template spreads its petals evenly over the ayah). Each ayah file is downloaded for the run only, trimmed of silence at both ends and joined; nothing is stored in the repository.
- An offline scan of 32 EveryAyah reciters (40 ayat each) found no digital silence inside any file. The x2 diagnostic Reel (nine of them, 2026-12-20) played on the owner's phone with no dropout, and he decided to use them for everything. Dispatch slot `x2` can be run again to re-check; `test_everyayah` in `config/reciters.json` is its list.
- Caption: reciter name and «بيانات القرآن مقدّمة من Quran Foundation». Quran Foundation advised checking each recording's licence with its rights holder.

## Known limits

- The Hijri date uses the Umm al-Qura calendar and can differ by a day from local moon sighting.
- Quran Foundation word timing often does not match the text word for word; those verses appear as a whole.
- Stories need a fresh upload of the video; if Facebook refuses it, only the log shows it.

## Frame (all Reels)

Facebook covers the top ~270 px and the bottom third of a Reel with its own buttons and caption, so the passage stays above y ~1450 and the footer sits at y 1500: the site address (`kunuzalmihrab.com`), the page name (كنوز المحراب) and the small designer credit. Under the ayah there is one small line naming the surah and the ayah (`سورة الأعلى · الآية ٢`, and `Surah Al-A'la · Ayah 2` on the English Reels), in Arabic-Indic digits on the Arabic Reels. The wording lives in `tools/reels-studio/labels.mjs`. That line never wraps: it shrinks to fit, down to 20 px. A long ayah grows the card downwards and, if it still needs room, the card starts higher, but the card never reaches past y 1440 so it can never touch the footer at y 1500. A blue Facebook mark was drawn next to the page name until 2026-12-23; the owner asked for it to be removed, so no platform mark is burned into a Reel (`tests/content.test.mjs` keeps it out).

## English Reels (2026-12-20)

- Slots `g1` and `g2` (two a day, around 12:00 and 19:00 UTC): the audio is the Saheeh International translation read by Ibrahim Walk (EveryAyah, `config/reciters.json` > `english`), the Arabic ayah stays on screen as written in the Tanzil file, and the English text sits under it. Caption and hashtags are in English.
- The English text and the English surah name are fetched from the Quran Foundation API during the run (`translation_id` 20) and are never stored in the repository. Footnote marks are removed; the words are the translator's own.
- The text must fit the frame (the font shrinks to a floor); a passage whose Arabic or English text still does not fit, or any failed check, moves on to the next passage like every other Reel.
- Caption credit: «English translation (Saheeh International) read by Ibrahim Walk» and «Quran data provided by Quran Foundation». The translation has its own rights holder; remove the translator name from the caption or the slot from the schedule if a platform or the rights holder objects. The posts in other languages (i1..i3) still use no translation.

## Try-out Reels y1..y3 (2026-12-20)

Dispatch-only, never scheduled: y1 Fussilat 41:30-31 (Alafasy), y2 Al-Kahf 18:46 (Maher Al-Muaiqly), y3 Qaf 50:16 (Husary). Normal Reels with the usual caption, for trying different sheikhs on Facebook. Defined in `FIXED` in `publish-reel.mjs`.

## Tree Reels z1, z2 (2026-12-20; scheduled daily from 2026-12-20)

Dispatch-only try-outs of the flower idea as a growing tree (`tree` template in `demo-templates.mjs`): a branch grows for each phrase of the passage, with a cluster of leaves and the phrase at its tip. Same passages, phrases and checks as the flower Reels (every word shown is a word of the ayah). Not scheduled until the owner has seen them.

## Interactive posts q1..q5, r1, r2 (2026-12-20)

Everything is computed from the day number, so a question and its answer always match (the answers come in the evening: `r1` after `q1 q2 q4`, `r2` after `q3`).
- Quran text is the Tanzil file, verbatim. The only change on a card is the hidden last words in `q1` and colour on letters in `r2`.
- Surah names come from `data/surah-names.json`; the ayah counts are counted from the Tanzil file. Only surahs named in that file are used (64 of 114).
- Tajweed (`q3`, `r2`): the Quran Foundation endpoint `verses/uthmani_tajweed` is read during the run (not stored) and only tells which letters carry which rule. The Tanzil text and the markup are compared character by character and the ayah is skipped when they differ, so the drawn text is never the markup's text. The rule names (`TAJWEED_RULES` in `quiz.mjs`) are names only: no definition or explanation is written. The caption carries the Quran Foundation credit line. **The rule names and the choice of the QF classes should be reviewed by a scholar before relying on them.**
- `q5` uses the Arabic reciter names of `config/reciters.json`.
- Nothing is read from the comments, and the posts never tell people to comment, vote, tag or share: Meta demotes such "engagement bait" (and, when it is repeated, the whole Page). The posts only ask a question; the evening post gives the answers.
- Change the schedule in `TABLE` in `.github/workflows/reels.yml` (`q1:4:27` = name, first hour UTC, index). Remove a slot from the table to stop it.

## Which passage a slot shows

The slots that draw from one list take consecutive places of it and each day moves on by their number (`PASSAGE_GROUPS` in `publish-reel.mjs`): every passage comes up, none twice on one day. Before 2026-12-20 the plain Reel number was used and, since 15 slots a day and lists of 18, 24 or 33 passages share a factor of 3, each flower slot only reached 6 of 18 passages and `e1 e2` never showed 8 of the 24 selected passages. The reciter rotation is unchanged.

## Ramadan table (2026-12-20)

`tools/chain/plan.mjs` asks Node for the Hijri month (Umm al-Qura, Riyadh time). When it is 9 (Ramadan 1448 starts about 8-9 February 2027) four more slots join the table: `k1:2` (pre-dawn meal), `k2:8` (morning), `k3:12` (before iftar, about 15:00-15:30 UTC in Mecca and Cairo in winter) and `k4:16` (after iftar), each with the usual 3-hour window. The rest of the schedule is unchanged. The captions say «رمضان كريم 🌙» and the hashtags already add #Ramadan in that month.

## More passages (2026-12-20)

`QURAN_PASSAGES` 33 to 71, `DUA_PASSAGES` 8 to 30 (Quran verses that are supplications), `SELECTED_PASSAGES` 24 to 41; well-known verses about patience, mercy, repentance, trust in Allah and the Hereafter. The list only names surah:ayah ranges: the text is always taken from the Tanzil file, and a test checks that every listed ayah exists there. 20 surah names were added to `data/surah-names.json` for them. Passages too long for the 90 second limit with a slow reciter are skipped automatically (the next passage is tried).

## Text posts that point to the site, w1..w5 (2026-12-20)

Five a day (about 04:00, 08:00, 11:00, 15:00 and 19:00 UTC, each with the usual 3-hour window), Arabic only. Each is a text post with a link to one section of kunuzalmihrab.com taken from `data/site-sections.json` (name of the section and the site's own tagline), in one of four wordings. The five of a day are consecutive sections, so none repeats on one day and every section comes in turn. To add a section, add it to that file with its labels in every language.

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

`tools/chain/limits.mjs`: after code 368 nothing is tried for 6 hours, after a second refusal in a row 12, then 24. For the throttling codes (4, 17, 32, 341, 613, 80001) it is 1, 2, 4 and 8 hours. One post that goes through ends it. A slot chosen by hand is not held back, so one test run by hand is always possible.

Manual catch-up: Actions > Reels > Run workflow > slot `auto`, mode `publish` makes one missed slot. `tests/chain.test.mjs` plays days of the chain on a model of GitHub's queue, with runs by hand at random moments and with GitHub failing.

## The status page and the messages (2026-12-25)

The `README.md` on the branch `reels-state` is the one place that says what happened: a first line (working, paused by the owner, or limited by Facebook and until when), today's posts with their link or the reason they failed, what is left today, the AI pictures used, yesterday, and a count for each day of the last week.

- `tools/status/page.mjs` draws it from the log. `tools/shared/state.mjs` saves it in the same commit as the log, so the two cannot disagree. If the page cannot be drawn, the log is saved without it.
- A post that could not even be made (no picture, no passage passed the quality gate) is written in the log too (`tools/status/note.mjs`, `stage: "make"`), with the last error of the maker. It is tried again like any other, up to three times, and it does not make the other posts wait.
- The watchdog writes on it every time it looks, so a pause shows there within a few hours.
- The page is public. It holds slots, times, links to public posts and error texts cleaned of links and long codes; nothing about the owner.

Telegram: a failed run sends one message with the post, the reason and the two links (`tools/status/tell.mjs`). The watchdog and the health check use the same bot (`tools/shared/telegram.mjs`). It needs the repository secrets TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID; without them nothing is sent.

## Footage template (real moving clips)

`footage` is the template of every regular Reel (owner decision 2026-12-20; the older drawn templates are still in the code but not in the rotation, flower and tree Reels keep their own design). It puts real clips (nature, water, sky, animals) behind the recitation: 2 to 5 clips per Reel with a slow push-in and a different transition between each pair, no ornaments. The text, the recitation and the word highlight are the same engine as the other templates. Fixed footer: `kunuzalmihrab.com`, under it the page name with the Facebook mark, and `Designed by KHALED ELARABY`; under the ayah only its number.

- `config/footage.json` is the registry: one record per clip (source page, direct file, licence, date checked). Only clips under the Mixkit Stock Video Free License are listed (commercial use allowed, attribution not required; text read 2026-12-20).
- The clips are not stored in this repository. They are downloaded from Mixkit while a Reel is rendered and deleted afterwards. Do not add video files to the repository.
- Most clips are 4K landscape and are cropped to 9:16 from the centre; a few are 1080p vertical.
- To add a clip: add its record to the registry (the test `footage registry` checks the fields). To remove one: delete its record.
- Pexels and Pixabay are not used: their APIs need a key and ask for a visible credit link, which conflicts with the no-credit rule for Reels.

### Footage template update (2026-12-20)

- No black frames at the start (the recitation begins at 0.5 s and the picture is on screen from the first frame); the ending fades out over 0.7 s with a shorter silent tail.
- Larger verse text, an even soft darkening behind it (no round dark patch), the footer unchanged.
- The clip library grew to 514 Mixkit clips: nature, mosques (aerial, mist, sunset), dark gold Islamic geometry, night sky and stars, aurora, rain. Every clip was looked at before it was added, all under the Mixkit Stock Video Free License. Mosque and geometry clips are 720p (the largest size Mixkit offers for them); the others are 4K.
- Test hook: `FOOTAGE_IDS=id1,id2,...` renders exactly those clips.
