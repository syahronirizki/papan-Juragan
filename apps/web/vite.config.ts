import preact from '@preact/preset-vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [preact()],
  // Every asset stays a hashed file on our own host: cacheable, and no data: exceptions in the CSP.
  build: { assetsInlineLimit: 0 },
});
