import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.js',
  workers: 1,
  timeout: 20000,
  reporter: 'list',
  use: {
    baseURL: 'https://localhost:19443',
    browserName: 'chromium',
    viewport: { width: 393, height: 852 },
    hasTouch: true,
    ignoreHTTPSErrors: true,
    // The fixture owns an isolated CA. Production uses manual trust, not this switch.
    launchOptions: { args: ['--ignore-certificate-errors'] },
  },
});
