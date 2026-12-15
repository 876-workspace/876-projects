/**
 * Release identity for a Projects deployment: the app by tag and resolved
 * commit, the SDK built from that tag, and an optional private provider
 * package pinned by version and SHA-256. Nothing here reads the 876 monorepo.
 */
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, normalize } from 'node:path'

export const MANIFEST_SCHEMA = 1
export const RELEASE_DIR = '.release'
export const MANIFEST_FILE = join(RELEASE_DIR, 'release.json')
export const BUILD_FILE = join(RELEASE_DIR, 'build.json')
export const PROVIDER_FILE = join(RELEASE_DIR, 'provider.tgz')
export const PROVIDER_DIR = join(RELEASE_DIR, 'provider')

/**
 * Build inputs the tagged app must not receive. Features, schema and MCP
 * tools ship in the tagged source, and the private provider package is
 * installed into node_modules, never substituted into a bundle.
 */
export const RETIRED_BUILD_ENV = [
  'PROJECTS_EXTENSIONS_ENTRY',
  'PROJECTS_API_EXTENSIONS_ENTRY',
  'PROJECTS_MCP_EXTENSIONS_ENTRY',
  'PROJECTS_SCHEMA_EXTENSIONS_DIR',
  'PROJECTS_PROVIDERS_ENTRY',
]

/**
 * Where the API loads the private provider package from at startup
 * (`apps/api/src/providers/hosted-package.ts` imports it by this name).
 */
export const PROVIDER_INSTALL_DIR =
  'apps/api/node_modules/@876/projects-provider-876'

const TAG = /^v\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/
const SHA1 = /^[0-9a-f]{40}$/
const SHA256 = /^[0-9a-f]{64}$/
const VERSION = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/

export function assertTag(tag) {
  if (!TAG.test(tag ?? ''))
    throw new Error(
      `Release tag must look like v1.2.3 or v1.2.3-rc.1, got "${tag}".`
    )
  return tag
}

/** `v1.2.3` at `0123456789ab…` → `v1.2.3-0123456789ab`. Immutable per pair. */
export function releaseName(tag, commit) {
  assertTag(tag)
  if (!SHA1.test(commit))
    throw new Error(`Commit must be a full SHA-1, got "${commit}".`)
  return `${tag}-${commit.slice(0, 12)}`
}

export function sha256File(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex')
}

export function git(dir, args) {
  const result = spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8' })
  if (result.status !== 0)
    throw new Error(`git ${args.join(' ')} failed: ${result.stderr.trim()}`)
  return result.stdout.trim()
}

/** Resolves a tag to its commit and proves the commit is on the release branch. */
export function resolveTag(sourceDir, tag, branch, run = git) {
  assertTag(tag)
  const commit = run(sourceDir, [
    'rev-parse',
    '--verify',
    `refs/tags/${tag}^{commit}`,
  ])
  if (!SHA1.test(commit)) throw new Error(`Tag ${tag} resolved to "${commit}".`)
  try {
    run(sourceDir, ['merge-base', '--is-ancestor', commit, branch])
  } catch {
    throw new Error(`Tag ${tag} (${commit}) is not on ${branch}.`)
  }
  return commit
}

/**
 * Checks an extracted provider package against its pin and the tagged app.
 * Its runtime dependencies must already be in the app's frozen lockfile at
 * the same exact version, so the build installs nothing outside it.
 */
export function checkProvider({
  packageJson,
  packageDir,
  pin,
  sdkVersion,
  appDependencies,
}) {
  const problems = []
  if (packageJson.name !== pin.package)
    problems.push(
      `provider package is ${packageJson.name}, pinned ${pin.package}`
    )
  if (packageJson.version !== pin.version)
    problems.push(
      `provider version is ${packageJson.version}, pinned ${pin.version}`
    )
  for (const [name, version] of Object.entries(
    packageJson.dependencies ?? {}
  )) {
    if (appDependencies[name] !== version)
      problems.push(
        `provider dependency ${name}@${version} is not in the app at that exact version (app has ${appDependencies[name] ?? 'none'})`
      )
  }
  const sdkPeer = packageJson.peerDependencies?.['@876/projects']
  if (sdkPeer && sdkPeer !== sdkVersion)
    problems.push(
      `provider expects SDK ${sdkPeer}, the tag builds SDK ${sdkVersion}`
    )
  const entry = providerEntry(packageJson)
  if (!entry) problems.push('provider package has no exports["."].node entry')
  else if (packageDir && !existsSync(join(packageDir, entry)))
    problems.push(`provider entry ${entry} is missing from the package`)
  return problems
}

/** Relative path of the provider's server entry inside its package. */
export function providerEntry(packageJson) {
  const root = packageJson.exports?.['.']
  const entry = typeof root === 'string' ? root : (root?.node ?? root?.default)
  if (typeof entry !== 'string') return undefined
  const path = normalize(entry)
  return path.startsWith('..') ? undefined : path
}

export function parseProviderPin({ package: name, version, sha256 }) {
  if (!name && !version && !sha256) return null
  if (!name || !VERSION.test(version ?? '') || !SHA256.test(sha256 ?? ''))
    throw new Error(
      'A provider needs --provider-package, an exact --provider-version and a 64-hex --provider-sha256.'
    )
  return { package: name, version, sha256 }
}

export function createManifest({
  repository,
  tag,
  commit,
  sdk,
  provider,
  stagedAt,
}) {
  return {
    schema: MANIFEST_SCHEMA,
    name: releaseName(tag, commit),
    app: { repository, tag, commit },
    sdk: { package: sdk.name, version: sdk.version, source: `${tag}:sdk` },
    provider: provider ? { ...provider, file: PROVIDER_FILE } : null,
    stagedAt,
  }
}

/** Validates a manifest read from disk; returns a list of problems. */
export function validateManifest(manifest) {
  const problems = []
  if (manifest?.schema !== MANIFEST_SCHEMA)
    problems.push(`schema must be ${MANIFEST_SCHEMA}`)
  try {
    if (manifest.name !== releaseName(manifest.app?.tag, manifest.app?.commit))
      problems.push('name does not match app tag and commit')
  } catch (error) {
    problems.push(error.message)
  }
  if (!manifest?.sdk?.version) problems.push('sdk.version is missing')
  const provider = manifest?.provider
  if (provider) {
    try {
      parseProviderPin(provider)
    } catch (error) {
      problems.push(error.message)
    }
    if (!provider.entry) problems.push('provider.entry is missing')
  }
  return problems
}

/** Environment for the release build: retired composition inputs removed. */
export function buildEnv(base) {
  const env = { ...base }
  const removed = RETIRED_BUILD_ENV.filter((key) => env[key])
  for (const key of RETIRED_BUILD_ENV) delete env[key]
  env.NODE_OPTIONS ??= '--max-old-space-size=4096'
  env.NEXT_TELEMETRY_DISABLED = '1'
  return { env, removed }
}

/**
 * The frozen, serial build. Each step runs alone; the first failure stops the
 * release. The SDK is packed from the same tree, so it is the tag's SDK.
 * A pinned provider is installed after the frozen install (which would prune
 * it) into the API's node_modules, where the API imports it at startup; the
 * API bundle keeps it external, so the same build serves Community.
 */
export function buildSteps({ root, target = 'all', manifest }) {
  const install = { name: 'install', cmd: 'pnpm install --frozen-lockfile' }
  const provider = manifest?.provider
    ? [
        {
          name: 'provider',
          cmd: `rm -rf '${PROVIDER_INSTALL_DIR}' && mkdir -p '${dirname(PROVIDER_INSTALL_DIR)}' && cp -R '${join(PROVIDER_DIR, 'package')}' '${PROVIDER_INSTALL_DIR}'`,
          expect: join(PROVIDER_INSTALL_DIR, manifest.provider.entry),
        },
      ]
    : []
  // `pack` runs the SDK's prepack build, so the tarball is built from this tree.
  const sdk = [
    {
      name: 'sdk',
      cmd: `pnpm --filter @876/projects pack --pack-destination '${join(root, RELEASE_DIR, 'artifacts')}'`,
    },
  ]
  const api = {
    name: 'api',
    cmd: 'pnpm build:api',
    expect: 'apps/api/dist/server.js',
  }
  // Releases build on hosts without headroom for the type-check pass; types
  // are checked before merge. Local `pnpm build` and CI still type check.
  const web = {
    name: 'web',
    cmd: 'NEXT_SKIP_BUILD_TYPECHECK=1 pnpm build:next',
    expect: '.next/BUILD_ID',
  }
  if (target === 'api') return [install, ...provider, ...sdk, api]
  if (target === 'web') return [install, ...sdk, web]
  if (target === 'all') return [install, ...provider, ...sdk, api, web]
  throw new Error(`Unknown build target "${target}"; use all, api or web.`)
}

export function parseArgs(argv) {
  const args = {}
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (!arg.startsWith('--')) throw new Error(`Unexpected argument "${arg}".`)
    const [key, inline] = arg.slice(2).split('=', 2)
    if (inline !== undefined) args[key] = inline
    else if (argv[i + 1] && !argv[i + 1].startsWith('--')) args[key] = argv[++i]
    else args[key] = true
  }
  return args
}
