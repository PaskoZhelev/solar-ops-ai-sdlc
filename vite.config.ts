import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string;
};

// GitHub Pages serves the app from /<repo>/. deploy.yml passes BASE_PATH from actions/configure-pages.
const base = process.env.BASE_PATH ?? '/solar-ops-ai-sdlc/';

export default defineConfig({
  base,
  plugins: [react()],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  test: {
    // Plain Node tests only: the automation scripts, plus pure functions in src/ if a ticket asks for one.
    environment: 'node',
    include: ['scripts/**/*.test.ts', 'src/**/*.test.ts'],
    passWithNoTests: true,
  },
});
