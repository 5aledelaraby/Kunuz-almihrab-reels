# Mihrab Reels

Makes and posts Quran recitation Reels for the Kunuz Al Mihrab Facebook Page (https://kunuzalmihrab.com), run by GitHub Actions.

- Quran text: Tanzil Project (https://tanzil.net), CC BY 3.0, copied verbatim in `data/sources/` with its header kept.
- Recitation audio and word timing: Quran Foundation API (Quran.com). The audio is downloaded during a run and deleted by it; nothing from the API is stored here.
- Secret needed: `FB_PAGE_TOKEN` (repository secret).
- Manual run: Actions > Reels > Run workflow. Scheduled runs happen only when the repository variable `REELS_MODE` is `publish`.
