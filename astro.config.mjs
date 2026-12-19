import { defineConfig } from 'astro/config';
import { locales, defaultLocale } from './src/i18n/config.ts';

const site = process.env.SITE_URL || 'https://example.com';
const base = process.env.BASE_PATH || '/';

export default defineConfig({
  site,
  base,
  trailingSlash: 'always',
  build: { assets: 'lp-assets' },
  i18n: {
    locales,
    defaultLocale,
    routing: { prefixDefaultLocale: true },
  },
});
