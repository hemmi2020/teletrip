import { defineConfig } from '@playwright/test';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendDir = path.resolve(__dirname, '../..');

export default defineConfig({
  testDir: './specs',
  workers: 1,
  retries: 0,
  timeout: 30000,
  expect: {
    timeout: 10000,
  },
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:5174',
    trace: 'retain-on-failure',
    browserName: 'chromium',
    viewport: { width: 1280, height: 800 },
  },
  webServer: {
    command: 'npx vite --port 5174 --host 127.0.0.1',
    cwd: frontendDir,
    url: 'http://127.0.0.1:5174',
    reuseExistingServer: false,
    timeout: 120000,
    env: {
      ...process.env,
      VITE_BASE_URL: 'http://127.0.0.1:3000',
      VITE_API_BASE_URL: 'http://127.0.0.1:3000/api',
    },
  },
});
