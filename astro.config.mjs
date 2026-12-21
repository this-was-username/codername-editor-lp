import { defineConfig } from 'astro/config';
import { locales, defaultLocale } from './src/i18n/config.ts';

import {
  readdir,
  readFile,
  writeFile,
} from 'node:fs/promises';

import {
  basename,
  dirname,
  join,
  relative,
  sep,
} from 'node:path';

import { fileURLToPath } from 'node:url';

const site = process.env.SITE_URL || 'https://example.com';
const base = process.env.BASE_PATH || '/';

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });

  const files = await Promise.all(
    entries.map(async (entry) => {
      const file = join(dir, entry.name);

      return entry.isDirectory()
        ? walk(file)
        : entry.isFile()
          ? [file]
          : [];
    }),
  );

  return files.flat();
}

function preloadLandingAssets() {
  return {
    name: 'preload-landing-assets',

    hooks: {
      'astro:build:done': async ({ dir, logger }) => {
        const outDir = fileURLToPath(dir);
        const files = await walk(outDir);

        const js = files.find((file) =>
          /^Landing\.astro_astro_type_script_index_0_lang\.[\w-]+\.js$/.test(
            basename(file),
          ),
        );

        if (!js) {
          logger.warn(
            `Preload assets not found: JS=${!!js}`,
          );
          return;
        }

        const assets = [
          { file: js, as: 'modulepreload' },
        ];

        const htmlFiles = files.filter((file) =>
          file.endsWith('.html'),
        );

        for (const htmlFile of htmlFiles) {
          let html = await readFile(htmlFile, 'utf8');

          const tags = assets.map(({ file, as }) => {
            const href = relative(
              dirname(htmlFile),
              file,
            ).split(sep).join('/');

            const url = href.startsWith('.')
              ? href
              : `./${href}`;

            return as === "modulepreload"
              ? `<link rel="modulepreload" href="${url}"">`
              : `<link rel="preload" href="${url}" as="${as}">`;
          });

          const additions = tags
            .filter((tag) => !html.includes(tag))
            .join('\n');

          if (!additions) continue;

          html = html.replace(
            /<\/head>/i,
            `${additions}\n</head>`,
          );

          await writeFile(htmlFile, html);
        }

        logger.info(
          `Preloaded assets injected into ${htmlFiles.length} HTML files.`,
        );
      },
    },
  };
}

export default defineConfig({
  integrations: [preloadLandingAssets()],

  site,
  base,

  trailingSlash: 'always',

  build: {
    assets: 'lp-assets',
  },

  i18n: {
    locales,
    defaultLocale,
    routing: {
      prefixDefaultLocale: true,
    },
  },
});