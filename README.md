# Codername Editor LP (Astro)

    npm install
    npm run dev        # http://localhost:4321/
    npm run build      # dist/ を生成

- `public/img/screenshot.jpg` にヒーロー画像を置く (OGP画像にも使われます)
- 文言は `src/i18n/en.json` / `ja.json`、デザインは `src/styles/global.css`
- 言語を足すときは `src/i18n/config.ts` の `locales` / `labels` / `ogLocale` と JSON を追加
- サブパス配置: `SITE_URL=https://example.com BASE_PATH=/lp npm run build`
  (出力は `dist/` 直下に作られるので、VS Code 側の成果物の `lp/` にコピーして使う)
