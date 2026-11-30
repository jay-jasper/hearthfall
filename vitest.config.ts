import { defineConfig } from 'vitest/config';

// Vitest 5 dropped vitest.workspace.ts / defineWorkspace. The three projects
// (style, sim, game) are the same split the plan asked for.
export default defineConfig({
  test: {
    projects: ['packages/*', 'apps/*'],
  },
});
