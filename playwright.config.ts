import { defineConfig } from '@playwright/test';
const port = Number(process.env.E2E_PORT || '3000');
export default defineConfig({
  testDir: './e2e',
  workers: 1,
  use: { baseURL: `http://127.0.0.1:${port}`, trace: 'retain-on-failure' },
  webServer: {
    command:
      process.env.PLAYWRIGHT_PRODUCTION === '1'
        ? `npm start -- --port ${port}`
        : `npm run dev -- --port ${port}`,
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: false,
    env: { LOCAL_DEMO: '1', APP_ORIGIN: `http://127.0.0.1:${port}`, FREE_PROVIDERS_CONFIRMED: '0' },
    timeout: 120000,
  },
});
