import { defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => ({
  // Relative, so the build also works below a path.
  base: './',
  build: { target: 'es2022', rolldownOptions: { input: ['index.html', 'player.html', 'library.html'] } },
  // Mode "still" is for the visual tests: an edit must not reload a page halfway through one.
  server: mode === 'still' ? { watch: null } : {},
  test: { include: ['src/**/*.test.ts'] },
}));
