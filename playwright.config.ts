import { defineConfig, devices } from '@playwright/test';

const externalBaseUrl = process.env['E2E_BASE_URL'];
const localPort = 4300;
const executablePath = process.env['E2E_CHROMIUM_PATH'];

export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.e2e.ts',
  forbidOnly: !!process.env['CI'],
  reporter: 'list',
  use: {
    baseURL: externalBaseUrl ?? `http://localhost:${localPort}`,
    trace: 'retain-on-failure',
    launchOptions: executablePath ? { executablePath } : {},
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: externalBaseUrl
    ? undefined
    : {
        command: `bun run build && bun e2e/serve.mjs ${localPort}`,
        url: `http://localhost:${localPort}`,
        timeout: 180_000,
        reuseExistingServer: false,
      },
});
