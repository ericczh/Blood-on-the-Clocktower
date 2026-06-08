import { defineConfig } from '@playwright/test'

// E2E 跑在测试服务器(5557,挂 DB 副本)上,不碰真实数据。
export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  expect: { timeout: 8_000 },
  fullyParallel: false,
  workers: 1,
  reporter: 'line',
  use: {
    baseURL: 'http://127.0.0.1:5557',
    headless: true,
    actionTimeout: 8_000,
  },
})
