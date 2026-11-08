import { defineConfig } from 'tsup'
import type { Plugin } from 'esbuild'
import {
  hostedEntry,
  EXTENSIONS_MANIFEST_SPECIFIER,
  isExtensionsManifestImport,
} from '../scripts/hosted-substitution-rule.mjs'

const hostedMcpExtensionsEntry = hostedEntry('PROJECTS_MCP_EXTENSIONS_ENTRY')

// Replaces the empty Community tool-pack manifest with the hosted
// distribution's at build time. Source never references the private module.
const mcpExtensionsSubstitution: Plugin = {
  name: 'mcp-extensions-substitution',
  setup(build) {
    if (!hostedMcpExtensionsEntry) return
    build.onResolve({ filter: EXTENSIONS_MANIFEST_SPECIFIER }, (args) =>
      isExtensionsManifestImport(args.path, args.importer)
        ? { path: hostedMcpExtensionsEntry }
        : undefined
    )
  },
}

export default defineConfig({
  entry: [
    'src/index.ts',
    'src/capture-cli.ts',
    'src/doctor-cli.ts',
    'src/identity-backfill-cli.ts',
  ],
  outDir: 'dist',
  format: ['esm'],
  target: 'node22',
  platform: 'node',
  sourcemap: true,
  clean: true,
  noExternal: ['@876/projects', '@876/agent-runtime'],
  esbuildPlugins: [mcpExtensionsSubstitution],
  esbuildOptions(options) {
    options.conditions = [
      ...(options.conditions ?? []),
      'react-server',
      'projects-source',
    ]
  },
  banner: {
    js: '#!/usr/bin/env node',
  },
})
