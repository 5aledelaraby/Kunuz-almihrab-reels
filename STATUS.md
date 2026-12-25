# Status

**As of 26 December 2026**, `main` at `3175868` (#17).

What was posted, what failed and why is not on this page: the program writes it by itself on the [status page](https://github.com/5aledelaraby/Kunuz-almihrab-reels/tree/reels-state) (Arabic). This page is about the code and is written by hand; newer than it are always the [merged](https://github.com/5aledelaraby/Kunuz-almihrab-reels/pulls?q=is%3Apr+is%3Amerged+sort%3Aupdated-desc) and [open](https://github.com/5aledelaraby/Kunuz-almihrab-reels/pulls) pull requests.

## Running

- Publishing: **paused** (`REELS_MODE` is `pause`; read from the Watchdog's log of 25 December, 21:34 UTC).
- Last posts: 2 on 24 December. One try on 25 December, 02:46 UTC, was refused with code 368.
- Watchdog and Health run by themselves, see the pause and do nothing.

## Waiting

| What                                                                                   | Waits for                                                                |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Posting again                                                                          | Facebook's block to end, then the owner's switch                         |
| The first real post made by the new code (#8 to #16 were tried against stand-ins only) | The same                                                                 |
| Whether the Page's token may read the Page's own posts (if not, the log alone guards)  | The first real run                                                       |
| Branches never merged: `ai-prompts`, `own-clips`, `hyperframes-experiment`             | The owner: keep or delete. Trials of 23 December; nothing runs from them |

No open pull requests.

## Latest changes

| Date (UTC) | What                                                                   | PR       |
| ---------- | ---------------------------------------------------------------------- | -------- |
| 25 Dec     | The workflow says not to try during a Facebook block                   | #17      |
| 24 Dec     | Seven Reels a day instead of thirteen posts                            | #16      |
| 24 Dec     | Rotation of passages, answers after their questions, texts that fit    | #14      |
| 24 Dec     | Credits: nothing on pictures, no Tanzil or Quran.com line in captions  | #13      |
| 24 Dec     | The status page                                                        | #12 #15  |
| 24 Dec     | AI pictures are counted before they are made                           | #11      |
| 24 Dec     | Every post at most once, also when a run is killed or repeated         | #10      |
| 24 Dec     | The chain cannot be ended by a run by hand; a watchdog starts it again | #8 #9    |
| 24 Dec     | The pause switch stops every run; 90 minutes between posts             | #4 to #7 |

How each part works: [README.md](README.md).
