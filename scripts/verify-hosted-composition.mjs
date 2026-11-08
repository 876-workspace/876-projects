#!/usr/bin/env node
/**
 * Hosted composition proof (M1).
 *
 * Builds the web app with a private hosted extension entry substituted for
 * the public `@/app-host/extensions` module, then verifies the private
 * component's marker string is present in the compiled server output and
 * absent from the community build.
 */
import { execFileSync } from 'node:child_process'
import {
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const nextDir = join(root, '.next')
const marker =
  process.env.PROJECTS_EXTENSIONS_PROOF_MARKER || 'HOSTED-EXTENSION-MARKER-876'
const fixture = process.env.PROJECTS_EXTENSIONS_PROOF_ENTRY
  ? resolve(process.env.PROJECTS_EXTENSIONS_PROOF_ENTRY)
  : join(root, 'spikes/hosted-composition/private-extensions.tsx')

if (!existsSync(fixture))
  throw new Error('Private extension fixture missing: ' + fixture)

const run = (command, args, env) =>
  execFileSync(command, args, {
    cwd: root,
    env: {
      ...process.env,
      NODE_OPTIONS: '--max-old-space-size=4096',
      ...env,
    },
    stdio: 'inherit',
    maxBuffer: 64 * 1024 * 1024,
  })

function grepBuiltOutput(dir) {
  if (!existsSync(dir)) return false
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    const stat = statSync(path)
    if (stat.isDirectory()) {
      if (grepBuiltOutput(path)) return true
      continue
    }
    if (!/\.(js|html|txt)$/.test(name)) continue
    try {
      if (readFileSync(path, 'utf8').includes(marker)) return true
    } catch {
      // Binary chunk; marker is plain text, skip.
    }
  }
  return false
}

const hostedOnly = process.argv.includes('--hosted-only')
if (!hostedOnly) {
  console.log('Community build (no private extension)...')
  rmSync(nextDir, { recursive: true, force: true })
  run('pnpm', ['build:next'], { PROJECTS_EXTENSIONS_ENTRY: '' })
  if (grepBuiltOutput(join(nextDir, 'server')))
    throw new Error('Marker leaked into the community build output.')
  console.log('Community build is clean of the private marker.')
}

console.log('Hosted build (private extension aliased in)...')
if (!hostedOnly) rmSync(nextDir, { recursive: true, force: true })
run('pnpm', ['build:next'], { PROJECTS_EXTENSIONS_ENTRY: fixture })
if (!grepBuiltOutput(join(nextDir, 'server')))
  throw new Error('Marker not found in the hosted build output.')
console.log('Hosted build compiled the private extension surface.')

// Dev mode: `next dev` runs Turbopack, so the config must alias the same entry.
const devFixture = join(root, 'scripts/fixtures/dev-extensions-entry.tsx')
const devAlias = (entry) => {
  const script =
    "import('./next.config.ts').then(m => console.log(JSON.stringify(m.default.turbopack?.resolveAlias ?? null)))"
  const out = execFileSync('pnpm', ['exec', 'tsx', '-e', script], {
    cwd: root,
    env: { ...process.env, PROJECTS_EXTENSIONS_ENTRY: entry },
    encoding: 'utf8',
    timeout: 120_000,
  })
  return JSON.parse(out.trim().split('\n').pop())
}
console.log('Dev web (Turbopack alias)...')
if (devAlias('')?.['@/app-host/extensions'])
  throw new Error('Community dev config aliases the extensions entry.')
if (devAlias(devFixture)?.['@/app-host/extensions'] !== devFixture)
  throw new Error('Hosted dev config does not alias the extensions entry.')
console.log('Dev web aliases the private extension entry like the build.')
