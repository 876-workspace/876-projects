#!/usr/bin/env node
/**
 * Builds a staged Projects release in place, one step at a time.
 *
 *   cd <release> && node scripts/release/build.mjs [--target all|api|web]
 *
 * Reads .release/release.json, re-proves the provider checksum, runs a frozen
 * install, installs the pinned provider package into the API's node_modules,
 * builds and packs the tag's SDK, then builds the API and the web app. Steps never run in parallel:
^ * hosts without measured headroom for concurrent Next and tsup builds.
 * Writes .release/build.json with the produced artifact identities.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import {
  BUILD_FILE,
  MANIFEST_FILE,
  PROVIDER_FILE,
  RELEASE_DIR,
  buildEnv,
  buildSteps,
  parseArgs,
  sha256File,
  validateManifest,
} from './release-lib.mjs'

function fail(message) {
  console.error(`build: ${message}`)
  process.exit(1)
}

const root = resolve('.')
let args
try {
  args = parseArgs(process.argv.slice(2))
} catch (error) {
  fail(error.message)
}
if (!existsSync(join(root, MANIFEST_FILE)))
  fail(
    `${MANIFEST_FILE} is missing; run from a release staged by scripts/release/stage.mjs.`
  )

const manifest = JSON.parse(readFileSync(join(root, MANIFEST_FILE), 'utf8'))
const problems = validateManifest(manifest)
if (problems.length) fail(`invalid manifest:\n  - ${problems.join('\n  - ')}`)
if (manifest.provider) {
  const actual = sha256File(join(root, PROVIDER_FILE))
  if (actual !== manifest.provider.sha256)
    fail(
      `staged provider SHA-256 is ${actual}, manifest pins ${manifest.provider.sha256}.`
    )
}

let steps
try {
  steps = buildSteps({ root, target: args.target ?? 'all', manifest })
} catch (error) {
  fail(error.message)
}
const { env, removed } = buildEnv(process.env)
if (removed.length)
  console.error(
    `build: ignoring retired composition inputs: ${removed.join(', ')}`
  )

console.error(`build ${manifest.name} (${args.target ?? 'all'})`)
const started = Date.now()
for (const step of steps) {
  const at = Date.now()
  console.error(`\n== ${step.name}: ${step.cmd}`)
  const result = spawnSync(step.cmd, {
    cwd: root,
    env,
    shell: true,
    stdio: 'inherit',
  })
  if (result.status !== 0)
    fail(`step ${step.name} exited ${result.status ?? result.signal}`)
  if (step.expect && !existsSync(join(root, step.expect)))
    fail(`step ${step.name} finished without ${step.expect}`)
  console.error(
    `== ${step.name} done in ${Math.round((Date.now() - at) / 1000)}s`
  )
}

const artifacts = join(root, RELEASE_DIR, 'artifacts')
const sdkFiles = existsSync(artifacts)
  ? readdirSync(artifacts).filter((f) => f.endsWith('.tgz'))
  : []
if (sdkFiles.length !== 1)
  fail(`expected one packed SDK in ${artifacts}, found ${sdkFiles.length}.`)
const buildIdFile = join(root, '.next/BUILD_ID')
const record = {
  release: manifest.name,
  commit: manifest.app.commit,
  target: args.target ?? 'all',
  sdk: {
    file: join(RELEASE_DIR, 'artifacts', sdkFiles[0]),
    sha256: sha256File(join(artifacts, sdkFiles[0])),
  },
  provider: manifest.provider
    ? { version: manifest.provider.version, sha256: manifest.provider.sha256 }
    : null,
  api: existsSync(join(root, 'apps/api/dist/server.js'))
    ? {
        server: 'apps/api/dist/server.js',
        sha256: sha256File(join(root, 'apps/api/dist/server.js')),
      }
    : null,
  web: existsSync(buildIdFile)
    ? { buildId: readFileSync(buildIdFile, 'utf8').trim() }
    : null,
  builtAt: new Date().toISOString(),
  seconds: Math.round((Date.now() - started) / 1000),
}
writeFileSync(join(root, BUILD_FILE), JSON.stringify(record, null, 2) + '\n')
console.error(`\nbuilt ${manifest.name}; record in ${BUILD_FILE}`)
