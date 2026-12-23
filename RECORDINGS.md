# Recordings

Everything that shows xibe moving is a real recording of the real binary:
the session on the home page, the clips in the docs (hover a key like
`Ctrl+K`, or a phrase with a dotted underline), and the README's GIF
(https://xibe.ai/xibe.gif, the home session filmed off the live page). They're
recorded in a PTY with a scripted model, in both of xibe's themes, and
they stay current by themselves.

## It updates itself

`deploy/xibe-recordings.timer` runs `deploy/recordings.sh` every 3 hours,
and the deploy webhook runs it a minute after an xibe release is published.
It compares the latest release with the versions the recordings show
(`demo/recordings.json`, `public/clips/manifest.json`). When xibe moved,
it re-records in its own checkout (`~/.cache/xibe-recordings`), checks
every recording, commits what passed and pushes, which deploys the site.

Nothing broken is published:

- the home session must pass `scripts/check-demo.mjs` (every tool card
  finished, none half-drawn or duplicated),
- every clip must pass its own `expect` checks (text that has to be on
  screen at a named moment).

A recording that shows the same UI as the published one (timings and
spinners aside) keeps the published file, so a release that didn't change
the UI adds nothing to git. The raw PTY captures are never committed. The
GIF lives in `/var/www/xibe-media`, outside git and the deploy, and is
re-filmed (`scripts/render-gif.mjs`) once a new home session is live.

A recording that fails keeps its last good version and is listed in the log
(`/tmp/xibe-recordings.log`). Usually that means xibe's UI changed and
the clip's key script or checks need a look.

## By hand

```sh
node scripts/update-recordings.mjs            # whatever is out of date
node scripts/update-recordings.mjs --force    # everything
node scripts/record-clips.mjs model-picker    # one clip
node scripts/clips-coverage.mjs               # which docs keys have a clip
XIBE_BIN=~/src/agentty/build/xibe …     # record an unreleased build
```

## Adding a clip

1. Add an entry to `scripts/demo-clips.mjs`: a title, the keys in the docs
   that should show it (`on`, optionally limited to a heading with `context`),
   the key script (`keys`), scripted model turns if it needs the model
   (`steps`), and `expect` checks for the moments that matter (`mark`).
2. `node scripts/record-clips.mjs <id>`. If a check fails, the report prints
   the screen at that moment.
3. Any `[[key]]` it lists in `on` now plays it. To mark a phrase in the docs
   (xibe repo, `docs/website/*.md`), write `[the model picker](clip:model-picker)`.
   An unrecorded clip renders as plain text, never as a broken link.
4. To show it in the page itself, put `:::clip <id>` on its own line. It gets
   the clip's `title` above and its `caption` below, shows one screen before
   it plays (the `poster` mark, else the last screen; this is in the HTML, so
   it is there without JS), plays when it scrolls into view, and has play/pause,
   restart and a progress line you can click, drag, or step with the arrow
   keys. On a phone it is shown with readable letters and pans sideways; "fit"
   shows the whole screen. `node scripts/check-inline-clips.mjs <url>` checks a
   page's inline clips in a headless browser.

`node scripts/check-links.mjs` (after `next build`) lists every dead page link
and `#anchor` in the built site; deploy.sh runs it and reports, without
blocking the deploy.

A clip that needs more than the shared project brings `files` (a slow script,
a dev server). One whose model turns don't come in a fixed order (a background
job reports back as a new message) gives `pick({ turn, toolResults, has })`
instead of `steps`, and `subSteps` for its subagent.
`node scripts/clip-marks.mjs <screen.json>` prints a recording's screen at each
mark, which is what the `expect` checks see.

Run `node scripts/clips-coverage.mjs` to see which keys still have no clip.
