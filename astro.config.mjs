import cloudflare from '@astrojs/cloudflare';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'astro/config';

const EXCLUDED_SITEMAP_PATHS = new Set([
  '/admin',
  '/admin/',
  '/notes/submit',
  '/notes/submit/',
  '/404',
  '/404/',
  '/404.html',
  '/sitemap.xml',
]);

export default defineConfig({
  site: 'https://aryanhamedani.dev',
  output: 'static',
  session: false,
  adapter: cloudflare({
    imageService: 'passthrough',
  }),
  integrations: [
    mdx(),
    sitemap({
      filter: (page) => {
        const { pathname } = new URL(page);
        if (EXCLUDED_SITEMAP_PATHS.has(pathname)) return false;
        if (pathname.startsWith('/admin/') || pathname.startsWith('/api/')) return false;
        return true;
      },
    }),
  ],
  vite: {
    plugins: [tailwindcss()],
  },
});
