#!/usr/bin/env node
/**
 * Hosted API provider composition proof (M1).
 *
 * Builds the API server with a private hosted provider entry substituted for
 * the empty hosted-compose slot, then verifies the private marker string is
 * present in the built bundle and absent from the community build, and that
 * the community build bundles no 876 providers (the slot throws).
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const outDir = join(root, 'apps/api/dist')
const marker = 'HOSTED-PROVIDER-MARKER-876'
const fixture = join(root, 'spikes/hosted-composition/private-providers.ts')

if (!existsSync(fixture))
  throw new Error('Private provider fixture missing: ' + fixture)

const run = (env) =>
  execFileSync('pnpm', ['build:api'], {
    cwd: root,
    env: { ...process.env, ...env },
    stdio: 'inherit',
    maxBuffer: 64 * 1024 * 1024,
  })

function grepOutput(needle = marker) {
  if (!existsSync(outDir)) return false
  for (const name of readdirSync(outDir)) {
    const path = join(outDir, name)
    if (!name.endsWith('.js')) continue
    if (statSync(path).isFile() && readFileSync(path, 'utf8').includes(needle))
      return true
  }
  return false
}

console.log('Community API build (no bundled providers)...')
run({ PROJECTS_PROVIDERS_ENTRY: '' })
if (grepOutput()) throw new Error('Marker leaked into the community API build.')
if (!grepOutput('876 providers are not installed in this build.'))
  throw new Error('Community API build does not carry the empty provider slot.')
console.log(
  'Community API build is clean of the private marker and bundles no 876 providers.'
)

console.log('Hosted API build (private providers aliased in)...')
run({ PROJECTS_PROVIDERS_ENTRY: fixture })
if (!grepOutput())
  throw new Error('Marker not found in the hosted API build output.')
console.log('Hosted API build compiled the private provider entry.')

// Dev mode: the `pnpm dev:api` loader must substitute the same module.
const devMarker = 'DEV-HOSTED-PROVIDER-MARKER-876'
const devEntry = join(root, 'scripts/fixtures/dev-providers-entry.ts')
const devProbe = join(root, 'scripts/fixtures/dev-providers-probe.ts')
const devLoader = join(root, 'apps/api/scripts/hosted-providers-loader.mjs')

function devOutput(entry) {
  const result = spawnSync(
    'pnpm',
    [
      'exec',
      'tsx',
      '--import',
      devLoader,
      '-C',
      'react-server',
      '-C',
      'projects-source',
      devProbe,
    ],
    {
      cwd: join(root, 'apps/api'),
      env: { ...process.env, PROJECTS_PROVIDERS_ENTRY: entry },
      encoding: 'utf8',
      timeout: 120_000,
    }
  )
  if (result.status !== 0)
    throw new Error('Dev provider probe failed: ' + result.stderr)
  return result.stdout
}

console.log('Dev API (loader without entry)...')
if (devOutput('').includes(devMarker))
  throw new Error('Marker leaked into the community dev API.')
console.log('Dev API (loader with private entry)...')
if (!devOutput(devEntry).includes(devMarker))
  throw new Error('Marker not found in the hosted dev API.')
console.log('Dev API substitutes the private provider entry like the build.')
