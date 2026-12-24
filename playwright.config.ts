import { defineConfig } from '@playwright/test';

const url = 'http://localhost:5198';

export default defineConfig({
  testDir: 'test/visual',
  // One set per system: name tags use the system's own font.
  snapshotPathTemplate: '{testDir}/snapshots/{platform}/{arg}{ext}',
  // Software rendering is slow, and one page takes about two cores.
  fullyParallel: true,
  workers: 3,
  timeout: 90_000,
  expect: { timeout: 30_000, toHaveScreenshot: { threshold: 0.03, maxDiffPixelRatio: 0.002 } },
  use: {
    baseURL: url,
    actionTimeout: 20_000,
    // The same map on every machine, whatever its graphics card.
    launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader-webgl', '--enable-unsafe-swiftshader'] },
  },
  webServer: { command: 'pnpm exec vite --mode still --port 5198 --strictPort', url },
});
