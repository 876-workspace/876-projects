#!/usr/bin/env node
/**
 * Stages one immutable Projects release directory from a tag.
 *
 *   node scripts/release/stage.mjs --tag v1.2.3 --out <releases-dir> \
 *     [--source .] [--branch origin/main] [--repository 876-workspace/876-projects] \
 *     [--provider ./projects-provider-876-0.1.0.tgz --provider-package @876/projects-provider-876 \
 *      --provider-version 0.1.0 --provider-sha256 <64 hex>] [--dry-run]
 *
 * Writes <out>/<tag>-<sha12>/ = `git archive` of the tag, plus `.release/`
 * with release.json and the verified provider. It never fetches, never
 * overwrites an existing release and never reads an 876 monorepo checkout.
 */
import { spawnSync } from 'node:child_process'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import {
  PROVIDER_DIR,
  PROVIDER_FILE,
  MANIFEST_FILE,
  checkProvider,
  createManifest,
  git,
  parseArgs,
  parseProviderPin,
  providerEntry,
  releaseName,
  resolveTag,
  sha256File,
} from './release-lib.mjs'

function fail(message) {
  console.error(`stage: ${message}`)
  process.exit(1)
}

function run(cmd, args, options = {}) {
  const result = spawnSync(cmd, args, {
    stdio: ['ignore', 'inherit', 'inherit'],
    ...options,
  })
  if (result.status !== 0)
    throw new Error(
      `${cmd} ${args.join(' ')} exited ${result.status ?? result.signal}`
    )
}

let args
try {
  args = parseArgs(process.argv.slice(2))
} catch (error) {
  fail(error.message)
}
if (!args.tag || !args.out) fail('--tag and --out are required.')

const source = resolve(args.source ?? '.')
const branch = args.branch ?? 'origin/main'
const repository = args.repository ?? '876-workspace/876-projects'

let commit, pin
try {
  commit = resolveTag(source, args.tag, branch)
  pin = parseProviderPin({
    package: args['provider-package'],
    version: args['provider-version'],
    sha256: args['provider-sha256'],
  })
} catch (error) {
  fail(error.message)
}
if (pin && !args.provider)
  fail('--provider <tarball> is required with a provider pin.')
if (args.provider && !pin)
  fail(
    '--provider needs --provider-package, --provider-version and --provider-sha256.'
  )

const name = releaseName(args.tag, commit)
const readAtTag = (path) =>
  JSON.parse(git(source, ['show', `${commit}:${path}`]))
const sdk = readAtTag('sdk/package.json')
const api = readAtTag('apps/api/package.json')

if (pin) {
  const actual = sha256File(resolve(args.provider))
  if (actual !== pin.sha256)
    fail(`provider SHA-256 is ${actual}, pinned ${pin.sha256}.`)
}

console.log(`release ${name}`)
console.log(`  app       ${repository}@${args.tag} = ${commit}`)
console.log(`  sdk       ${sdk.name}@${sdk.version} from ${args.tag}`)
console.log(
  `  provider  ${pin ? `${pin.package}@${pin.version} sha256:${pin.sha256}` : 'none (Community)'}`
)
if (args['dry-run']) process.exit(0)

const outDir = resolve(args.out)
const target = join(outDir, name)
if (existsSync(target))
  fail(`${target} already exists; releases are immutable.`)
mkdirSync(outDir, { recursive: true })
const temp = join(outDir, `.${name}.staging-${process.pid}`)
rmSync(temp, { recursive: true, force: true })
mkdirSync(temp)

try {
  const archive = spawnSync(
    'git',
    ['-C', source, 'archive', '--format=tar', commit],
    {
      maxBuffer: 2 ** 31,
    }
  )
  if (archive.status !== 0)
    throw new Error(`git archive failed: ${archive.stderr}`)
  run('tar', ['-x', '-C', temp], {
    input: archive.stdout,
    stdio: ['pipe', 'inherit', 'inherit'],
  })

  let provider = null
  if (pin) {
    mkdirSync(join(temp, PROVIDER_DIR), { recursive: true })
    copyFileSync(resolve(args.provider), join(temp, PROVIDER_FILE))
    // Re-hash the copy so the staged bytes, not the source file, are proven.
    if (sha256File(join(temp, PROVIDER_FILE)) !== pin.sha256)
      throw new Error('provider copy changed while staging.')
    run('tar', [
      '-xzf',
      join(temp, PROVIDER_FILE),
      '-C',
      join(temp, PROVIDER_DIR),
      '--no-same-owner',
    ])
    const packageDir = join(temp, PROVIDER_DIR, 'package')
    const packageJson = JSON.parse(
      readFileSync(join(packageDir, 'package.json'), 'utf8')
    )
    const problems = checkProvider({
      packageJson,
      packageDir,
      pin,
      sdkVersion: sdk.version,
      appDependencies: api.dependencies ?? {},
    })
    if (problems.length)
      throw new Error(`provider rejected:\n  - ${problems.join('\n  - ')}`)
    provider = { ...pin, entry: providerEntry(packageJson) }
  }

  const manifest = createManifest({
    repository,
    tag: args.tag,
    commit,
    sdk,
    provider,
    stagedAt: new Date().toISOString(),
  })
  mkdirSync(join(temp, '.release'), { recursive: true })
  writeFileSync(
    join(temp, MANIFEST_FILE),
    JSON.stringify(manifest, null, 2) + '\n'
  )
  renameSync(temp, target)
} catch (error) {
  rmSync(temp, { recursive: true, force: true })
  fail(error.message)
}
console.log(`staged ${target}`)
