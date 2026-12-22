import {fileURLToPath} from 'node:url'

import {defineConfig, devices} from '@playwright/test'

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.mjs',
  // Warm-up includes the app bundle and the lazily loaded HLS player.
  timeout: 180_000,
  outputDir: '../../.expo/playwright-results',
  use: {
    baseURL: process.env.WEB_E2E_URL ?? 'http://localhost:19009',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {...devices['Desktop Chrome'], channel: 'chromium'},
    },
    {name: 'firefox', use: devices['Desktop Firefox']},
    {name: 'webkit', use: devices['Desktop Safari']},
  ].map(project => ({
    ...project,
    use: {
      ...project.use,
      viewport: {width: 1363, height: 936},
      screen: {width: 1363, height: 936},
    },
  })),
  webServer: process.env.WEB_E2E_URL
    ? undefined
    : {
        cwd: fileURLToPath(new URL('../../', import.meta.url)),
        command: 'pnpm exec expo start --web --localhost --port 19009',
        env: {CI: '1', EXPO_NO_TELEMETRY: '1'},
        url: 'http://localhost:19009',
        timeout: 90_000,
        reuseExistingServer: !process.env.CI,
      },
})
