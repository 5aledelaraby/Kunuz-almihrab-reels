# HyperFrames experiment (branch `hyperframes-experiment`)

Status at 2026-12-23 02:50 ICT: **the template is written, the tool could not be installed or run here.** No render was
produced and no comparison video exists. Nothing in this folder is used by the live pipeline, and `main` is untouched.

## What HyperFrames is

`hyperframes` on npm, v0.10.63, Apache-2.0, from HeyGen: https://github.com/heygen-com/hyperframes (112,078 stars on
2026-12-22). It renders an HTML composition to MP4. Its CLI needs Node >= 22.19 (the runner has 22.24) and has
subcommands `init`, `render`, `check`, `snapshot`, `measure`, `compare` and others.

## What worked

- The package resolves and its tarball installs: `hyperframes@0.10.63`, CLI at `node_modules/hyperframes/bin/hyperframes.mjs`.
  It is deliberately NOT declared in `package.json` on this branch: adding it without a matching `package-lock.json`
  breaks `npm ci` in the Check workflow, which runs on every push to every branch (it did, on 6b9e44f, and that is
  what the red check was). Declare it together with the lockfile, in the same commit, when the install can finish.
- `hyperframes --help` runs and lists the full command surface.
- `experiments/hyperframes/reel.html` reproduces the current frame as HTML: three background clips cut at 11.30 s and
  16.95 s with the same 0.5 s cross-fade, the background grade as a CSS filter, the ayah text in Amiri Quran at 74 px
  with the same text stroke and shadow, the ornament inside the text as it is in the render, the ayah number in IBM
  Plex Sans Arabic at 30 px, and the footer at top 1500 px. The entrance (0.40 s fade with an 18 px rise, ending on the
  first word) is a CSS animation with the same timing.

## What blocked it

1. `npm i -D hyperframes` does not finish inside this sandbox. Three attempts were killed at the 100-118 s limit of a
   single command; the registry round-trips here take about two minutes for this dependency tree (hono, esbuild,
   fontkit, yauzl, adm-zip, giget, undici, postcss, citty, acorn, debug, ignore, open, yazl, and their children).
   The tool cannot be run in a background job either: detached processes are killed when the command returns.
2. Without its dependency tree the CLI starts but its subcommands fail on the first import, e.g.
   `hyperframes init` → `Cannot find package 'compare-versions' imported from .../dist/chunk-3GOWW5WF.js`.
   So `init`, `render` and `snapshot` could not be exercised at all, and the composition wrapper HyperFrames expects
   (its own timeline/attribute model) could not be verified against the real tool.
3. No render, therefore no comparison video and no render-time measurement. I will not estimate a number I did not
   measure.

## How to finish it

On a machine with a normal registry connection:

```
npm i -D hyperframes          # ~2-3 minutes, the step that failed here
npx hyperframes init --yes    # scaffold, then move reel.html into the composition it creates
npx hyperframes render <composition> -o reel-hyperframes.mp4
```

The clips are not in the repository (the pipeline downloads them at render time and deletes them). For a fair
comparison, copy the three clips the ffmpeg render used for this passage (`mixkit-100188`, `mixkit-44265`,
`mixkit-4365`) next to `reel.html` as `clip1.mp4`, `clip2.mp4`, `clip3.mp4`.

## What it would cost in GitHub Actions

- **Headless Chrome**: HyperFrames drives Chrome to rasterise every frame. A runner has Chrome available, but it is
  roughly 150 MB to install or to find, and it is the biggest new dependency in the job.
- **Time**: the ffmpeg render of this 23 s Reel takes about 50 s on this machine. A browser capture of 690 frames at
  1080x1920 is slower per frame than libx264 encoding, and HyperFrames adds its own encode; expect the Reel job to grow
  from about 1-2 minutes of render to several. That matters because the workflow has a three-hour slot window and
  currently makes one Reel per run.
- **Memory**: a 1080x1920 page plus a Chrome renderer plus ffmpeg in the same job is the risk area. The current job is
  ffmpeg-only and light; this would be the first browser in the pipeline.
- **Fonts**: HyperFrames has a `localize-fonts` command, which suggests it wants the fonts beside the composition rather
  than referenced from `node_modules` as the current render does.

## Verdict

Not worth switching on this evidence. The layout is reproducible in HTML, but the pipeline already renders it with
ffmpeg in under a minute with no browser, and the one thing HyperFrames would buy (richer HTML/CSS motion) is not what
the Reels need next. A real decision needs the render time measured on a runner, which is the first thing to do if this
is picked up again.
