// Smoke test for the packaged desktop app: launches the electron-builder `--dir` output
// and checks that the main window loads the bundled Angular app.
// Usage: bun run electron:smoke [path/to/packaged/executable]
import { _electron as electron } from '@playwright/test';
import { existsSync } from 'node:fs';
import path from 'node:path';

const executablePath = path.resolve(process.argv[2] ?? 'release/linux-unpacked/watch-list');
if (!existsSync(executablePath)) {
  throw new Error(`No packaged app at ${executablePath}. Run: bunx electron-builder --linux dir`);
}

const app = await electron.launch({
  executablePath,
  // CI runners do not allow Chromium's setuid/user-namespace sandbox.
  args: ['--no-sandbox'],
  timeout: 60_000,
});

try {
  const problems: string[] = [];
  const mainWindow = await app.firstWindow();
  mainWindow.on('pageerror', (error) => problems.push(`page error: ${error.message}`));
  mainWindow.on('console', (message) => {
    if (message.type() === 'error') problems.push(`console error: ${message.text()}`);
  });

  await mainWindow
    .getByRole('heading', { name: 'What should I watch now?' })
    .waitFor({ timeout: 30_000 });

  const isPackaged = await app.evaluate((electronMain) => electronMain.app.isPackaged);
  const url = mainWindow.url();
  const hasPreloadApi = await mainWindow.evaluate(() => 'electronAPI' in globalThis);

  if (!isPackaged) problems.push('app.isPackaged is false');
  if (!url.startsWith('file:')) problems.push(`window loaded ${url} instead of a file: URL`);
  if (!hasPreloadApi) problems.push('preload did not expose window.electronAPI');

  if (problems.length > 0) {
    throw new Error(`Electron smoke test failed:\n${problems.join('\n')}`);
  }
  console.log(`Electron smoke test passed (${url})`);
} finally {
  await app.close();
}
