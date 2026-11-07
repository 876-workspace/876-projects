import { defineConfig } from 'tsup'
import { resolve } from 'node:path'
import type { Plugin } from 'esbuild'

const hostedProvidersEntry = process.env.PROJECTS_PROVIDERS_ENTRY?.trim()

const hostedComposeSubstitution: Plugin = {
  name: 'hosted-compose-substitution',
  setup(build) {
    if (!hostedProvidersEntry) return
    const target = resolve(process.cwd(), hostedProvidersEntry)
    // A hosted distribution substitutes the bundled hosted providers with
    // its private implementation at build time. Source never references
    // the private module; this resolver performs the substitution.
    build.onResolve({ filter: /^\.\/hosted-compose(\.js)?$/ }, (args) =>
      args.importer.includes('/providers/index.') ? { path: target } : undefined
    )
  },
}

export default defineConfig({
  entry: ['src/server.ts', 'src/index.ts'],
  outDir: 'dist',
  format: ['esm'],
  target: 'node22',
  platform: 'node',
  sourcemap: true,
  clean: true,
  external: ['@prisma/client', '.prisma/client'],
  // Dependencies declared only by the API are not resolvable from the
  // Netlify function directory, so they ship inside dist.
  noExternal: ['@876/projects', 'server-only', 'express-rate-limit', 'graphql'],
  esbuildPlugins: [hostedComposeSubstitution],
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
