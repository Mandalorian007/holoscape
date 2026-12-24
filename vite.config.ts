import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative, so the build also works below a path.
  base: './',
  build: { target: 'es2022', rolldownOptions: { input: ['index.html', 'player.html'] } },
  test: { include: ['src/**/*.test.ts'] },
});
