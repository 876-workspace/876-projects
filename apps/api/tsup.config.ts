import { copyFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/server.ts', 'src/index.ts'],
  outDir: 'dist',
  format: ['esm'],
  target: 'node22',
  platform: 'node',
  sourcemap: true,
  clean: true,
  async onSuccess() {
    const snapshotSrc = resolve(
      'src/modules/ai-catalog/sources/models-dev.snapshot.json.gz'
    )
    const snapshotDest = resolve('dist/models-dev.snapshot.json.gz')
    if (existsSync(snapshotSrc)) {
      copyFileSync(snapshotSrc, snapshotDest)
    }
  },
  // The private provider package is installed beside a hosted release and
  // loaded at startup from this fixed name; it is never bundled.
  external: ['@prisma/client', '.prisma/client', '@876/projects-provider-876'],
  // Dependencies declared only by the API are not resolvable from the
  // Netlify function directory, so they ship inside dist.
  noExternal: ['@876/projects', 'server-only', 'express-rate-limit', 'graphql'],
  esbuildOptions(options) {
    options.conditions = [
      ...(options.conditions ?? []),
      'react-server',
      'projects-source',
    ]
  },
  banner: {
    js: [
      "import { createRequire as __createRequire } from 'node:module'",
      'const require = __createRequire(import.meta.url)',
    ].join('\n'),
  },
})
