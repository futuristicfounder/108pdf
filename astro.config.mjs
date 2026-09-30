// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import icon from 'astro-icon';
import tailwindcss from '@tailwindcss/vite';
import { tools } from './src/data/tools.ts';
import { officeDev } from './scripts/office-dev.mjs';

// Pro placeholder pages are noindex, so keep them out of the sitemap too.
const noindex = new Set(['/404', '/500',...tools.filter((t) => t.tier === 'soon').map((t) => `/${t.slug}`)]);

// https://astro.build/config
export default defineConfig({
  site: 'https://108pdf.com',
  trailingSlash: 'never',

  // Astro 7 defaults to 'jsx' whitespace rules; keep HTML rules so inline text keeps its spaces.
  compressHTML: true,

  build: { format: 'file' },
  prefetch: { prefetchAll: false, defaultStrategy: 'hover' },

  integrations: [
    icon(),
    sitemap({
      lastmod: new Date(),
      filter: (page) => !noindex.has(new URL(page).pathname.replace(/\/$/, '')),
    }),
  ],

  vite: {
    plugins: [tailwindcss(), officeDev()],
    optimizeDeps: { include: ['pdf-lib', 'jszip', '@matbee/libreoffice-converter/browser'] },
  },
});