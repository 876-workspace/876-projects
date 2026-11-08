import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { defineConfig } from 'tsup'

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
    define: { __MCP_BUILD_REVISION__: JSON.stringify(revision) },
    noExternal: ['@876/projects', '@876/agent-runtime'],
    esbuildOptions(esbuildOpts) {
      esbuildOpts.conditions = [
        ...(esbuildOpts.conditions ?? []),
        'react-server',
        'projects-source',
      ]
    },
    banner: {
      js: '#!/usr/bin/env node',
    },
    async onSuccess() {
      mkdirSync(outDir, { recursive: true })
      writeFileSync(join(outDir, '.build-revision'), `${revision}\n`, 'utf8')
    },
  }
})
