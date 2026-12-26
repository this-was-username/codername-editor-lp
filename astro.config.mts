import { defineConfig } from 'astro/config';
import { locales, defaultLocale } from './src/i18n/config.ts';

import {
  readdir,
  readFile,
  writeFile,
} from 'node:fs/promises';
import type { Dirent } from 'node:fs';
import {
  basename,
  dirname,
  join,
  relative,
  sep,
} from 'node:path';

import { fileURLToPath } from 'node:url';

import type { AstroIntegration } from 'astro';
import { minify } from 'html-minifier-terser';
const site = process.env.SITE_URL || 'https://example.com';
const base = process.env.BASE_PATH || '/';

// preloads injecting
async function walk(dir: string) {
  const entries = await readdir(dir, { withFileTypes: true });

  const files = await Promise.all(
    entries.map(async (entry: Dirent<string>): Promise<string[]> => {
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

function preloadLandingAssets(): AstroIntegration {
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

// inlnie js/css minify
function minifyInline(): AstroIntegration {
  return {
    name: 'minify-inline',

    hooks: {
      'astro:build:done': async ({ dir }) => {
        const outputDir = fileURLToPath(dir);

        async function processDirectory(directory: string) {
          const entries = await readdir(directory, {
            withFileTypes: true,
          });

          for (const entry of entries) {
            const path = join(directory, entry.name);

            if (entry.isDirectory()) {
              await processDirectory(path);
              continue;
            }

            if (!entry.name.endsWith('.html')) continue;

            const html = await readFile(path, 'utf8');

            const result = await minify(html, {
              minifyJS: true,
              minifyCSS: true,

              collapseWhitespace: false,
              removeComments: false,
              removeAttributeQuotes: false,
              removeRedundantAttributes: false,
              removeEmptyAttributes: false,
              normalizeAttributeValues: false,
            });

            await writeFile(path, result);
          }
        }

        await processDirectory(outputDir);
      },
    },
  };
}

export default defineConfig({
  integrations: [preloadLandingAssets(), minifyInline()],

  site,
  base,

  trailingSlash: 'always',

  build: {
    assets: 'a',
  },

  i18n: {
    locales: [...locales],
    defaultLocale,
    routing: {
      prefixDefaultLocale: true,
    },
  },
});