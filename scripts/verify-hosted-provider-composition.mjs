#!/usr/bin/env node
/**
 * Hosted API provider composition proof (M1).
 *
 * Builds the API server with a private hosted provider entry substituted for
 * the bundled hosted-compose module, then verifies the private marker string
 * is present in the built bundle and absent from the community build.
 */
import { execFileSync } from 'node:child_process'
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

function grepOutput() {
  if (!existsSync(outDir)) return false
  for (const name of readdirSync(outDir)) {
    const path = join(outDir, name)
    if (!name.endsWith('.js')) continue
    if (statSync(path).isFile() && readFileSync(path, 'utf8').includes(marker))
      return true
  }
  return false
}

console.log('Community API build (bundled providers)...')
run({ PROJECTS_PROVIDERS_ENTRY: '' })
if (grepOutput()) throw new Error('Marker leaked into the community API build.')
console.log('Community API build is clean of the private marker.')

console.log('Hosted API build (private providers aliased in)...')
run({ PROJECTS_PROVIDERS_ENTRY: fixture })
if (!grepOutput())
  throw new Error('Marker not found in the hosted API build output.')
console.log('Hosted API build compiled the private provider entry.')
