/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { sitePages } from './src/site/pages';

/** Public policy/price pages: written to dist/<slug>.html at build, served at /<slug> in dev. */
function sitePagesPlugin(): Plugin {
  return {
    name: 'playforge-site-pages',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = ((req as { url?: string }).url ?? '').split('?')[0].replace(/\.html$/, '').replace(/^\//, '');
        const page = sitePages().find((p) => p.slug === path);
        if (!page) return next();
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end(page.html);
      });
    },
    generateBundle() {
      for (const p of sitePages()) this.emitFile({ type: 'asset', fileName: `${p.slug}.html`, source: p.html });
    },
  };
}

export default defineConfig({
  plugins: [react(), sitePagesPlugin()],
  base: './',
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
