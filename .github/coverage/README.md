# Pulse Foundry coverage

Run from the repository root with Node.js 24:

```sh
npm ci --ignore-scripts --prefix .github/coverage
npm --prefix .github/coverage run coverage
```

The report counts authored editor, audio, model, synthesizer, and preview-server source. Existing tests and editor regressions run together. The editor uses DOM stand-ins for user events, local storage, and downloads; it does not measure browser rendering or real device audio. Unloaded authored files count as zero. No production build or deployment inputs change.

For the complete report including real Chromium:

```sh
npm exec --prefix .github/coverage -- playwright install chromium --only-shell
npm --prefix .github/coverage run coverage -- --browser
```

The browser test runs the editor over ephemeral loopback, checks genuine Web
Audio transport, reload recovery, and WAV/project downloads. The browser is
muted and does not test physical audio output. An installed Chromium can be
selected with `CHROMIUM_EXECUTABLE`; the default is Playwright's pinned browser.
The second CI report is non-blocking and leaves the original fixture report
and deployment checks intact.

Two defensive branches stay in the denominator. All synth callers pass one
of the four validated voice keys, so the branch after the last voice cannot
be reached with a valid loop. The preview server's final relative-path check
repeats containment after dot-leading components and alternate separators
have already been rejected.
