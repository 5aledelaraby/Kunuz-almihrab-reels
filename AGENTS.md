# Guide for an assistant working in this repository

Read this page and [STATUS.md](STATUS.md) before a job; [README.md](README.md) is the full manual. As of 26 December 2026.

The owner reads Arabic: answers to him are in Egyptian Arabic. Code, comments and commit messages are in English.

## What this is

A program that makes Quran Reels and posts them on the Facebook Page of كنوز المحراب. It runs only in GitHub Actions, in this public repository. The one thing it uses in Cloudflare is the AI that draws backgrounds. It does not touch the website, which has [its own repository](https://github.com/5aledelaraby/kunuzalmihrab).

## Before anything else: publishing is paused

- The switch is the repository variable `REELS_MODE`. `pause` stops every run, `publish` posts. Only the owner turns it.
- Facebook has blocked posting since 24 December (code 368, too many posts). Its support told him on 25 December that the block ends by itself, and that **any try before that gives the same error and can start the period again**. So while it lasts, no run is started, by hand either. It is over when facebook.com/account_status shows no restriction (#17).
- What the switch says now can be read without opening the settings: the first lines of the [status page](https://github.com/5aledelaraby/Kunuz-almihrab-reels/tree/reels-state), or the newest Watchdog run in Actions.

## How a change takes effect

There is no publishing step for code. A merge to `main` is used by the next run. Work on a branch, open a pull request, let `check` be green, merge on the owner's yes. A pull request posts nothing.

```bash
npm ci
npm test          # node's own test runner, with stand-ins for Facebook, GitHub and the AI
```

A `dry` run (Actions > Reels) makes a Reel and posts nothing, but it is stopped by the pause too.

Undo: revert the pull request's merge commit in a new pull request.

## Easy to get wrong

- **Every publishing run starts the next one.** With `REELS_MODE` on `publish`, one run (by hand or by GitHub's clock) sets the whole chain going again.
- **The log on the branch `reels-state` decides what was posted.** Runs write to it by themselves. It is not a working branch: nothing is merged from it or into it, and its README is drawn by the program.
- A slot goes out at most once. A post that Facebook has not confirmed stays "taken" on purpose; it is not a fault to clear.
- The schedule is the `TABLE` in `.github/workflows/reels.yml`. The scripts know more slots than it holds. A changed table needs the number in the test `workflow slots, scripts and table agree` too.
- The website's repository still has an old `reels.yml`. It is switched off, and a `publish` run there would post beside this one.

## Decisions the owner has made

| Decision                                                                                                                   | Date        |
| -------------------------------------------------------------------------------------------------------------------------- | ----------- |
| Seven posts a day, all of them Reels (#16)                                                                                 | 25 Dec 2026 |
| No source line on any picture, and no Tanzil or Quran.com line in a caption (#13)                                          | 24 Dec 2026 |
| The caption names the reciter and says «بيانات القرآن مقدّمة من Quran Foundation», as Quran Foundation's written reply asks | 20 Dec 2026 |
| No Facebook mark on the Reel (#2)                                                                                          | 23 Dec 2026 |
| Recitations come from EveryAyah; the Quran's text only from the Tanzil file, unchanged                                     | 20 Dec 2026 |
