import { defineConfig } from 'tsup'
import {
  hostedEntry,
  EXTENSIONS_MANIFEST_SPECIFIER,
  HOSTED_COMPOSE_SPECIFIER,
  isExtensionsManifestImport,
  isHostedComposeImport,
} from '../../scripts/hosted-substitution-rule.mjs'
import type { Plugin } from 'esbuild'

const hostedProvidersEntry = hostedEntry('PROJECTS_PROVIDERS_ENTRY')

const hostedComposeSubstitution: Plugin = {
  name: 'hosted-compose-substitution',
  setup(build) {
    if (!hostedProvidersEntry) return
    // A hosted distribution substitutes the bundled hosted providers with
    // its private implementation at build time. Source never references
    // the private module; this resolver performs the substitution.
    build.onResolve({ filter: HOSTED_COMPOSE_SPECIFIER }, (args) =>
      isHostedComposeImport(args.path, args.importer)
        ? { path: hostedProvidersEntry }
        : undefined
    )
  },
}

const hostedApiExtensionsEntry = hostedEntry('PROJECTS_API_EXTENSIONS_ENTRY')

const apiExtensionsSubstitution: Plugin = {
  name: 'api-extensions-substitution',
  setup(build) {
    if (!hostedApiExtensionsEntry) return
    // The empty Community manifest is replaced by the hosted distribution's
    // manifest (routers, guidance sources, jobs) at build time.
    build.onResolve({ filter: EXTENSIONS_MANIFEST_SPECIFIER }, (args) =>
      isExtensionsManifestImport(args.path, args.importer)
        ? { path: hostedApiExtensionsEntry }
        : undefined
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
  esbuildPlugins: [hostedComposeSubstitution, apiExtensionsSubstitution],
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
