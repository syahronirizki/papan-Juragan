import { defineConfig, devices } from '@playwright/test';

// Set E2E_BASE_URL to test something already running: the deployed site, or http://localhost:8788 beside `npm run dev`.
const running = process.env.E2E_BASE_URL;
const baseURL = running ?? 'http://localhost:8788';

// The 3D table is drawn in every test. On Windows, use the graphics card for it: drawing on the processor starves the tests.
const card = { launchOptions: { args: process.platform === 'win32' ? ['--use-angle=d3d11'] : [] } };
const BROWSERS = {
  chromium: { ...devices['Desktop Chrome'], ...card },
  edge: { ...devices['Desktop Edge'], channel: 'msedge', ...card },
  firefox: devices['Desktop Firefox'],
  webkit: devices['Desktop Safari'], // not the same as Safari, which only a Mac can show
};
/** One of the above. Another one than Chromium has to be installed first: npx playwright install firefox webkit */
const name = (process.env.E2E_BROWSER ?? 'chromium') as keyof typeof BROWSERS;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  // Every page holds and draws a whole 3D table. More at once than this and a computer with 16 GB runs out of memory.
  workers: 4,
  // A first visit loads the whole table, and beside three others that can take a while.
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: 'list',
  // No recordings: over a whole match one grows to 500 MB, and the test takes ten times as long. To look into a failure,
  // run that test alone with --trace retain-on-failure.
  use: { baseURL },
  projects: [{ name, use: BROWSERS[name] }],
  // No `url` here: Playwright would start as soon as it answers, which is before rooms work.
  webServer: running
    ? undefined
    : { command: 'node tools/dev.mjs --once', wait: { stdout: /Ready: http/ }, timeout: 90_000 },
});
