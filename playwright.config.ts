import { defineConfig, devices } from '@playwright/test';

// Set E2E_BASE_URL to test something already running: the deployed site, or http://localhost:8788 beside `npm run dev`.
const running = process.env.E2E_BASE_URL;
const baseURL = running ?? 'http://localhost:8788';

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  reporter: 'list',
  use: { baseURL, trace: 'retain-on-failure' },
  // The 3D table is drawn in every test. On Windows, use the graphics card for it: drawing on the processor starves the tests.
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], launchOptions: { args: process.platform === 'win32' ? ['--use-angle=d3d11'] : [] } } }],
  // No `url` here: Playwright would start as soon as it answers, which is before rooms work.
  webServer: running
    ? undefined
    : { command: 'node tools/dev.mjs --once', wait: { stdout: /Ready: http/ }, timeout: 90_000 },
});
