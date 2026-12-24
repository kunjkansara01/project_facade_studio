import { defineConfig } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const port = Number(process.env.FACADE_TEST_PORT || 8765);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('FACADE_TEST_PORT must be between 1024 and 65535.');
const baseURL = `http://127.0.0.1:${port}`;
const serverAlreadyRunning = process.env.FACADE_TEST_EXTERNAL === '1';

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.js',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  use: { baseURL, channel: process.env.FACADE_BROWSER || undefined, viewport: { width: 1440, height: 1000 } },
  webServer: serverAlreadyRunning ? undefined : {
    command: `"${process.env.FACADE_TEST_PYTHON || 'python'}" -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port ${port}`,
    cwd: root,
    env: { FACADE_DATA_DIR: mkdtempSync(join(tmpdir(), 'facade-e2e-')) },
    url: `${baseURL}/api/health`,
    timeout: 30_000,
  },
});
