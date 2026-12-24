import { test as base, expect, type BrowserContext, type BrowserContextOptions, type Page } from '@playwright/test';

interface Fixtures {
  /** Every uncaught exception and console.error so far. A test that provokes one on purpose must empty this. */
  problems: string[];
  /** Opens a separate browser context, as if on another device. */
  newPlayer: (options?: BrowserContextOptions) => Promise<Page>;
}

function watch(context: BrowserContext, problems: string[]): void {
  context.on('weberror', (event) => problems.push(`pageerror: ${event.error().message}`));
  context.on('console', (message) => {
    if (message.type() === 'error') problems.push(`console.error: ${message.text()}`);
  });
}

/** Use this instead of Playwright's own `test`: it fails any test whose pages reported an error (AC-10.8). */
export const test = base.extend<Fixtures>({
  problems: [
    async ({}, use) => {
      const problems: string[] = [];
      await use(problems);
      expect(problems, 'errors reported by the browser').toEqual([]);
    },
    { auto: true },
  ],
  context: async ({ context, problems }, use) => {
    watch(context, problems);
    await use(context);
  },
  newPlayer: async ({ browser, problems }, use) => {
    const contexts: BrowserContext[] = [];
    await use(async (options) => {
      const context = await browser.newContext(options);
      contexts.push(context);
      watch(context, problems);
      return context.newPage();
    });
    await Promise.all(contexts.map((context) => context.close()));
  },
});

export { expect };
