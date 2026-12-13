import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/cli.ts', 'src/api.ts'],
  format: ['esm'],
  target: 'node22',
  platform: 'node',
  clean: true,
  splitting: false,
  sourcemap: false,
  banner: { js: '#!/usr/bin/env node\n' },
  // Seatbelt stays a real dependency. Do not inline its source into dist/cli.js.
  external: ['@peritumai/seatbelt'],
});
