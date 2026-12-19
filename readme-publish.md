# Publishing `@hugolpz/lingualibre`

- npm: https://www.npmjs.com/package/@hugolpz/lingualibre
- GitHub: https://github.com/hugolpz/lingualibre-records
- Released: `0.5.0` (2026-12-19, release workflow: staged, approved with 2FA). `0.4.0` was published by hand.

## Versions

`npm version patch|minor|major` bumps `package.json`, commits and tags (`v0.2.0`). Needs a clean working tree. From `0.1.0`: patch → `0.1.1`, minor → `0.2.0`, major → `1.0.0`. A published version can never be reused.

## Manual release

Node/npm come from nvm: run `source ~/.nvm/nvm.sh` first (never `apt install npm`).

```bash
npm publish --dry-run      # check files and version
npm version minor
npm publish                # runs tests first
git push --follow-tags
```

npm requires 2FA to publish. On Linux, register the passkey with your phone ("Use a phone or tablet" QR code in Chrome) or a password manager. A new version can take a few minutes to appear.

## Automated release

[`.github/workflows/release.yml`](.github/workflows/release.yml) uses npm trusted publishing (OIDC, no token to store) in **stage** mode: on a version tag, CI tests the package and uploads it to a staging area; it goes live when you approve it with 2FA.

Trusted Publisher on npmjs.com → package → Settings: GitHub Actions, repo `hugolpz/lingualibre-records`, workflow `release.yml`, permissions `npm publish`, `npm stage publish`, `npm dist-tag`. Added 2026-12-19, validated by the first run (`v0.5.0`). A connection expires if unused for 2 days after creation: if the first release comes later, delete and re-create it just before.

Release steps:

1. `npm version minor && git push --follow-tags` (the workflow checks that the tag matches `package.json`).
2. GitHub → Actions → Release: wait for the run to pass.
3. npmjs.com → package → Staged Packages → Approve (2FA), or `npm stage list` then `npm stage approve <stage-id>`. The version is now live.
4. GitHub → Releases → publish the draft.

Once it works: npmjs.com → package → Settings → Publishing access → disallow tokens.
