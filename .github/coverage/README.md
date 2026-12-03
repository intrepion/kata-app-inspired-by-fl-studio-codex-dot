# Pulse Foundry coverage

Run from the repository root with Node.js 24:

```sh
npm ci --ignore-scripts --prefix .github/coverage
npm --prefix .github/coverage run coverage
```

The report counts authored editor, audio, model, synthesizer, and preview-server source. Existing tests and editor regressions run together. The editor uses DOM stand-ins for user events, local storage, and downloads; it does not measure browser rendering or real device audio. Unloaded authored files count as zero. No production build or deployment inputs change.
