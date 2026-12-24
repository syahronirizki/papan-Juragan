import { defineConfig } from 'vite';

export default defineConfig({
  // JSX needs no plugin: Vite reads from tsconfig.json that it is Preact's.
  // Every asset stays a hashed file on our own host: cacheable, and no data: exceptions in the CSP.
  build: { assetsInlineLimit: 0 },
});
