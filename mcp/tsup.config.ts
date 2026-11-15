import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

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

function git(...args: string[]): string | null {
  try {
    return execFileSync('git', args, {
      cwd: import.meta.dirname,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch {
    return null
  }
}

/** The launcher pins the revision; otherwise record HEAD and flag local edits. */
function buildRevision(): string {
  const pinned = process.env.PROJECTS_MCP_BUILD_REVISION?.trim()
  if (pinned) return pinned
  const head = git('rev-parse', '--short=12', 'HEAD')
  if (!head) return 'unknown'
  return git('status', '--porcelain') ? `${head}-dirty` : head
}

const pkg = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8')
) as { version?: unknown }

const clientVersion =
  typeof pkg.version === 'string' && pkg.version.length > 0
    ? pkg.version
    : '0.0.0'

const revision = buildRevision()

export default defineConfig((options) => {
  const outDir =
    typeof options.outDir === 'string' && options.outDir.length > 0
      ? options.outDir
      : join(import.meta.dirname, 'dist')
  return {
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
    define: {
      __MCP_BUILD_REVISION__: JSON.stringify(revision),
      __MCP_CLIENT_VERSION__: JSON.stringify(clientVersion),
    },
    noExternal: ['@876/projects', '@876/agent-runtime'],
    esbuildPlugins: [mcpExtensionsSubstitution],
    esbuildOptions(esbuildOpts) {
      esbuildOpts.conditions = [
        ...(esbuildOpts.conditions ?? []),
        'react-server',
        'projects-source',
      ]
    },
    // Bundled CommonJS dependencies need a real require in the ESM output.
    banner: {
      js: [
        '#!/usr/bin/env node',
        "import { createRequire as __createRequire } from 'node:module'",
        'const require = __createRequire(import.meta.url)',
      ].join('\n'),
    },
    async onSuccess() {
      mkdirSync(outDir, { recursive: true })
      writeFileSync(join(outDir, '.build-revision'), `${revision}\n`, 'utf8')
    },
  }
})
