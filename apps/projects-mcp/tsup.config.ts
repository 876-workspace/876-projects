import { defineConfig } from 'tsup'

export default defineConfig({
  entry: [
    'src/index.ts',
    'src/guidance-cli.ts',
    'src/capture-cli.ts',
    'src/presence-cli.ts',
    'src/doctor-cli.ts',
    'src/defer-cli.ts',
    'src/identity-backfill-cli.ts',
    'src/opencode-task-plugin.ts',
    'src/opencode-presence-plugin.ts',
    'src/opencode-guidance-plugin.ts',
  ],
  outDir: 'dist',
  format: ['esm'],
  target: 'node22',
  platform: 'node',
  sourcemap: true,
  clean: true,
  noExternal: ['@876/projects', '@876/core', '@876/time'],
  esbuildOptions(options) {
    options.conditions = [...(options.conditions ?? []), 'react-server']
  },
  banner: {
    js: '#!/usr/bin/env node',
  },
})
