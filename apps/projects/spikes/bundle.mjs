/**
 * Spike bundle measurement: minified ESM bytes for each engine entry.
 * Compares against SPIKE_BUDGETS.engineBundleBytes. Run via
 * `pnpm --filter @876/projects-app spikes:bundle` (or direct `node spikes/bundle.mjs`).
 */
import { build } from 'esbuild'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const BUDGET_BYTES = 350 * 1024

const entries = {
  editorjs: new URL('./editorjs/entry.ts', import.meta.url).pathname,
  tiptap: new URL('./tiptap/entry.ts', import.meta.url).pathname,
}

const outdir = mkdtempSync(join(tmpdir(), 'spikes-bundle-'))
let failed = false
try {
  for (const [name, entry] of Object.entries(entries)) {
    const outfile = join(outdir, `${name}.js`)
    await build({
      entryPoints: [entry],
      outfile,
      bundle: true,
      minify: true,
      format: 'esm',
      platform: 'browser',
      target: 'es2022',
      // @876/projects (schemas, converters, zod) ships once in D1 no matter
      // which engine wins; the budget compares engine weight only.
      external: ['@876/*'],
      logLevel: 'warning',
    })
    const bytes = readFileSync(outfile).length
    const status = bytes <= BUDGET_BYTES ? 'PASS' : 'FAIL'
    if (bytes > BUDGET_BYTES) failed = true
    console.log(
      `[spikes:bundle] ${name}: ${bytes} bytes (${(bytes / 1024).toFixed(1)} KiB) vs budget ${BUDGET_BYTES} — ${status}`
    )
  }
} finally {
  rmSync(outdir, { recursive: true, force: true })
}
if (failed) process.exitCode = 1
