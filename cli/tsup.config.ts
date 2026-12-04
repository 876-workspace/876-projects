import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { chmod, copyFile, mkdir } from 'node:fs/promises'
import { defineConfig, type Options } from 'tsup'

const pkg = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8')
) as { version?: unknown }

function buildCommit(): string {
  try {
    const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
      encoding: 'utf8',
    }).trim()
    return commit || 'unknown'
  } catch {
    return 'unknown'
  }
}

const base = {
  // `pnpm agent-tools:build` sets AGENT_TOOLS_DTS=0: the declaration step needs
  // over 2 GB and the CLI bundle's types are only needed when publishing.
  dts: process.env.AGENT_TOOLS_DTS !== '0',
  outDir: 'dist',
  format: ['esm'],
  target: 'node22',
  platform: 'node',
  sourcemap: true,
  // Harness hooks run dist/cli.js while it rebuilds; cleaning first leaves a
  // window with no entry, and every hook in it fails past its 10 s budget.
  clean: false,
  noExternal: ['@876/projects'],
  define: {
    __AGENT_RUNTIME_VERSION__: JSON.stringify(
      typeof pkg.version === 'string' && pkg.version.length > 0
        ? pkg.version
        : 'dev'
    ),
    __AGENT_RUNTIME_COMMIT__: JSON.stringify(buildCommit()),
  },
  esbuildOptions(options) {
    options.conditions = [...(options.conditions ?? []), 'projects-source']
  },
  // The bundled CommonJS dependencies (yaml) call require('process'); an ESM
  // bundle has no `require`, so esbuild's shim throws "Dynamic require of ...
  // is not supported" and every harness hook fails. Provide a real one.
  banner: {
    js: [
      '#!/usr/bin/env node',
      "import { createRequire as __createRequire } from 'node:module'",
      'const require = __createRequire(import.meta.url)',
    ].join('\n'),
  },
} satisfies Options

export default defineConfig([
  { ...base, entry: { cli: 'src/bin.ts', index: 'src/index.ts' } },
  // The always-on daemon is its own self-contained bundle: sharing chunks with
  // the CLI would load every Projects resource module into its memory.
  {
    ...base,
    entry: { daemon: 'src/daemon/main.ts' },
    splitting: false,
    dts: false,
  },
  {
    ...base,
    entry: { guard: 'src/guard/main.ts' },
    splitting: false,
    dts: false,
    async onSuccess() {
      const source = new URL('./src/guard/entry.sh', import.meta.url)
      const distDir = new URL('./dist/', import.meta.url)
      const target = new URL('./dist/guard.sh', import.meta.url)
      await mkdir(distDir, { recursive: true })
      await copyFile(source, target)
      await chmod(target, 0o755)
    },
  },
])
