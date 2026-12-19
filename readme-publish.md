# Publishing `@hugolpz/lingualibre`

- npm: https://www.npmjs.com/package/@hugolpz/lingualibre (formerly https://www.npmjs.com/package/@hugolpz/lingua-records)
- GitHub: https://github.com/hugolpz/lingualibre-records
- Released: `0.1.0`, `0.2.0`, `0.3.0` as `@hugolpz/lingua-records`; `0.4.0` as `@hugolpz/lingualibre` (by hand).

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

## Automated release (to set up)

Uses npm trusted publishing (no secret to store) in **stage** mode: CI uploads to a staging area, you approve with 2FA.

1. npmjs.com → package → Settings → Trusted Publisher → GitHub Actions: user `hugolpz`, repo `lingualibre-records`, workflow `release.yml`, allowed action `npm stage publish`. Done on 2026-12-15 for the old name `@hugolpz/lingua-records` only: set it up again on `@hugolpz/lingualibre`, just before the first automated release (a connection expires if unused for 2 days after creation).
2. Add `.github/workflows/release.yml`:

```yaml
name: Release
on:
  push:
    tags: ['v*']
permissions:
  contents: write   # GitHub Release
  id-token: write   # npm trusted publishing
jobs:
  publish:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          registry-url: https://registry.npmjs.org
      - run: npm install -g npm@latest   # stage publish needs npm >= 11.15.0
      - run: npm ci
      - run: npm test
      - run: npm stage publish
      - run: gh release create "$GITHUB_REF_NAME" --generate-notes --draft
        env:
          GH_TOKEN: ${{ github.token }}
```

3. Once it works: npmjs.com → package → Settings → Publishing access → disallow tokens.

Release steps:

1. `npm version minor && git push --follow-tags`
2. npmjs.com → package → Staged Packages → Approve (2FA). The version is now live.
3. GitHub → Releases → publish the draft.
