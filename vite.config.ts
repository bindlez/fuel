import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { serviceWorkerVersion } from './scripts/sw-version.mjs';

/**
 * Derive the service-worker cache name from every emitted chunk and the
 * contents of the shell. Any deploy that changes code, CSS, HTML, icons or
 * worker code gets a new cache; nothing has to be bumped by hand.
 */
function stampServiceWorker(): Plugin {
  return {
    name: 'fuel-stamp-service-worker',
    apply: 'build',
    closeBundle() {
      const manifest = JSON.parse(readFileSync('dist/asset-manifest.json', 'utf8')) as Record<
        string,
        { file?: string; css?: string[] }
      >;
      const files: string[] = [];
      for (const entry of Object.values(manifest)) {
        if (entry.file) files.push(entry.file);
        files.push(...(entry.css ?? []));
      }
      // Only the shell files the worker actually stores. Install-only icons and
      // the favicon are served by the browser, not read offline.
      const shellFiles = [
        'index.html',
        'theme-init.js',
        'manifest.webmanifest',
        'sw.js',
        'icons/icon-192.png',
        'icons/icon-512.png',
      ].sort();
      const shellContents = shellFiles.map((file) => readFileSync(resolve('dist', file)));
      const build = serviceWorkerVersion(files, shellContents);
      const path = resolve('dist/sw.js');
      const source = readFileSync(path, 'utf8');
      if (!source.includes('__BUILD__')) {
        throw new Error('service worker build marker is missing');
      }
      writeFileSync(path, source.replace('__BUILD__', build));
    },
  };
}

export default defineConfig({
  plugins: [stampServiceWorker()],
  base: '/',
  build: {
    target: 'es2020',
    assetsInlineLimit: 4096,
    reportCompressedSize: true,
    // The service worker reads this to precache every core screen for offline
    // use without pulling the large optional barcode decoder into the install.
    manifest: 'asset-manifest.json',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('@zxing')) return 'barcode-scanner';
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: true,
  },
});
