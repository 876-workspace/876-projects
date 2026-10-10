/**
 * D1 production bundle measurement: minified ESM bytes for the production
 * Tiptap editor chunk (the React.lazy split point in richdoc/field).
 * Same esbuild method as apps/projects spikes:bundle; @876/*, React, and
 * ReactDOM are external because the app ships them once in shared chunks.
 * Run via `pnpm --filter @876/projects-ui bundle:richdoc`.
 */
import { build } from 'esbuild'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const BUDGET_BYTES = 350 * 1024

const entry = new URL('../src/richdoc/editor.tsx', import.meta.url).pathname
const outdir = mkdtempSync(join(tmpdir(), 'richdoc-bundle-'))
try {
  const outfile = join(outdir, 'editor.js')
  await build({
    entryPoints: [entry],
    outfile,
    bundle: true,
    minify: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    external: ['@876/*', 'react', 'react-dom', 'react/jsx-runtime'],
    logLevel: 'warning',
  })
  const bytes = readFileSync(outfile).length
  const status = bytes <= BUDGET_BYTES ? 'PASS' : 'FAIL'
  console.log(
    `[bundle:richdoc] editor: ${bytes} bytes (${(bytes / 1024).toFixed(1)} KiB) vs budget ${BUDGET_BYTES} — ${status}`
  )
  if (bytes > BUDGET_BYTES) process.exitCode = 1
} finally {
  rmSync(outdir, { recursive: true, force: true })
}
