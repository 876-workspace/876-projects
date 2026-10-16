import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/guard-cli.ts', 'src/broker-cli.ts'],
  outDir: 'dist',
  format: ['esm'],
  target: 'node22',
  platform: 'node',
  sourcemap: true,
  clean: true,
  noExternal: ['@876/projects'],
  banner: {
    js: '#!/usr/bin/env node',
  },
})
