import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import {
  PROVIDER_INSTALL_DIR,
  RETIRED_BUILD_ENV,
  buildEnv,
  buildSteps,
  checkProvider,
  createManifest,
  parseArgs,
  parseProviderPin,
  providerEntry,
  releaseName,
  resolveTag,
  validateManifest,
} from './release-lib.mjs'

const commit = '0123456789abcdef0123456789abcdef01234567'
const sha256 = 'a'.repeat(64)
const pin = { package: '@876/projects-provider-876', version: '0.1.0', sha256 }
const providerJson = {
  name: '@876/projects-provider-876',
  version: '0.1.0',
  exports: {
    '.': { browser: null, types: './dist/index.d.ts', node: './dist/index.js' },
  },
  dependencies: { jose: '6.2.9', zod: '4.4.3' },
  peerDependencies: { '@876/projects': '0.0.0' },
}

test('release names pair the tag with a 12-character commit', () => {
  assert.equal(releaseName('v1.2.3', commit), 'v1.2.3-0123456789ab')
  assert.equal(releaseName('v1.2.3-rc.1', commit), 'v1.2.3-rc.1-0123456789ab')
  assert.throws(() => releaseName('main', commit), /Release tag/)
  assert.throws(() => releaseName('v1.2.3', 'abc'), /full SHA-1/)
})

test('a provider pin needs package, exact version and checksum together', () => {
  assert.equal(parseProviderPin({}), null)
  assert.deepEqual(parseProviderPin(pin), pin)
  assert.throws(() => parseProviderPin({ ...pin, version: '^0.1.0' }), /exact/)
  assert.throws(() => parseProviderPin({ ...pin, sha256: 'abc' }), /64-hex/)
  assert.throws(
    () => parseProviderPin({ version: '0.1.0' }),
    /provider-package/
  )
})

test('the provider entry is the node export inside the package', () => {
  assert.equal(providerEntry(providerJson), 'dist/index.js')
  assert.equal(providerEntry({ exports: { '.': './x.js' } }), 'x.js')
  assert.equal(providerEntry({ exports: { '.': '../escape.js' } }), undefined)
  assert.equal(providerEntry({}), undefined)
})

test('a provider must match its pin, the tag SDK and the app lockfile', () => {
  const ok = {
    packageJson: providerJson,
    pin,
    sdkVersion: '0.0.0',
    appDependencies: { jose: '6.2.9', zod: '4.4.3' },
  }
  assert.deepEqual(checkProvider(ok), [])
  const problems = checkProvider({
    ...ok,
    packageJson: { ...providerJson, version: '0.2.0' },
    sdkVersion: '0.1.0',
    appDependencies: { jose: '6.2.8' },
  })
  assert.equal(problems.length, 4)
  assert.match(problems.join('\n'), /version is 0.2.0/)
  assert.match(problems.join('\n'), /jose@6.2.9/)
  assert.match(problems.join('\n'), /zod@4.4.3/)
  assert.match(problems.join('\n'), /expects SDK 0.0.0/)
})

test('manifests round-trip through validation', () => {
  const manifest = createManifest({
    repository: 'org/repo',
    tag: 'v1.0.0',
    commit,
    sdk: { name: '@876/projects', version: '1.0.0' },
    provider: { ...pin, entry: 'dist/index.js' },
    stagedAt: '2026-11-29T00:00:00.000Z',
  })
  assert.equal(manifest.name, 'v1.0.0-0123456789ab')
  assert.equal(manifest.provider.file, '.release/provider.tgz')
  assert.deepEqual(validateManifest(manifest), [])
  assert.deepEqual(validateManifest({ ...manifest, provider: null }), [])
  assert.match(
    validateManifest({ ...manifest, name: 'other' }).join(),
    /name does not match/
  )
  assert.match(
    validateManifest({
      ...manifest,
      provider: { ...manifest.provider, sha256: 'x' },
    }).join(),
    /64-hex/
  )
})

test('the build env drops every retired composition input, the provider entry included', () => {
  const base = Object.fromEntries(
    RETIRED_BUILD_ENV.map((key) => [key, '/876/x'])
  )
  assert.ok(RETIRED_BUILD_ENV.includes('PROJECTS_PROVIDERS_ENTRY'))
  const { env, removed } = buildEnv(base)
  assert.deepEqual(removed, RETIRED_BUILD_ENV)
  for (const key of RETIRED_BUILD_ENV) assert.equal(env[key], undefined)
  assert.equal(env.NODE_OPTIONS, '--max-old-space-size=4096')
})

test('a pinned provider is installed into the API node_modules after the frozen install', () => {
  const manifest = { provider: { ...pin, entry: 'dist/index.js' } }
  const steps = buildSteps({ root: '/rel', manifest })
  assert.deepEqual(
    steps.map((s) => s.name),
    ['install', 'provider', 'sdk', 'api', 'web']
  )
  const provider = steps[1]
  assert.equal(
    PROVIDER_INSTALL_DIR,
    'apps/api/node_modules/@876/projects-provider-876'
  )
  assert.match(provider.cmd, /cp -R '\.release\/provider\/package'/)
  assert.ok(provider.cmd.endsWith(`'${PROVIDER_INSTALL_DIR}'`))
  assert.equal(provider.expect, `${PROVIDER_INSTALL_DIR}/dist/index.js`)
  assert.deepEqual(
    buildSteps({ root: '/rel', target: 'api', manifest }).map((s) => s.name),
    ['install', 'provider', 'sdk', 'api']
  )
  assert.deepEqual(
    buildSteps({ root: '/rel', target: 'web', manifest }).map((s) => s.name),
    ['install', 'sdk', 'web']
  )
  assert.ok(
    !buildSteps({ root: '/rel', manifest: { provider: null } }).some(
      (s) => s.name === 'provider'
    )
  )
})

test('build steps are frozen and serial, SDK before the apps', () => {
  const steps = buildSteps({ root: '/rel' })
  assert.deepEqual(
    steps.map((s) => s.name),
    ['install', 'sdk', 'api', 'web']
  )
  assert.equal(steps[0].cmd, 'pnpm install --frozen-lockfile')
  assert.match(
    steps[1].cmd,
    /pack --pack-destination '\/rel\/.release\/artifacts'/
  )
  assert.deepEqual(
    buildSteps({ root: '/rel', target: 'api' }).map((s) => s.name),
    ['install', 'sdk', 'api']
  )
  assert.throws(
    () => buildSteps({ root: '/rel', target: 'mcp' }),
    /Unknown build target/
  )
})

test('argument parsing accepts --key value, --key=value and flags', () => {
  assert.deepEqual(parseArgs(['--tag', 'v1.0.0', '--out=/x', '--dry-run']), {
    tag: 'v1.0.0',
    out: '/x',
    'dry-run': true,
  })
  assert.throws(() => parseArgs(['stray']), /Unexpected/)
})

test('tags resolve only when their commit is on the release branch', () => {
  const dir = mkdtempSync(join(tmpdir(), 'release-tag-'))
  try {
    const g = (...args) =>
      execFileSync('git', ['-C', dir, ...args], {
        encoding: 'utf8',
        env: {
          ...process.env,
          GIT_AUTHOR_NAME: 't',
          GIT_AUTHOR_EMAIL: 't@t',
          GIT_COMMITTER_NAME: 't',
          GIT_COMMITTER_EMAIL: 't@t',
        },
      }).trim()
    g('init', '-q', '-b', 'main')
    mkdirSync(join(dir, 'a'))
    writeFileSync(join(dir, 'a/f'), '1')
    g('add', '.')
    g('commit', '-qm', 'one')
    g('tag', '-a', 'v1.0.0', '-m', 'v1.0.0')
    const head = g('rev-parse', 'HEAD')
    assert.equal(resolveTag(dir, 'v1.0.0', 'main'), head)
    g('checkout', '-qb', 'side')
    writeFileSync(join(dir, 'a/f'), '2')
    g('commit', '-qam', 'two')
    g('tag', 'v1.1.0')
    g('checkout', '-q', 'main')
    assert.throws(() => resolveTag(dir, 'v1.1.0', 'main'), /not on main/)
    assert.throws(() => resolveTag(dir, 'v9.9.9', 'main'), /rev-parse/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('staging requires an explicit --repository', () => {
  const stage = join(dirname(fileURLToPath(import.meta.url)), 'stage.mjs')
  const result = spawnSync(
    process.execPath,
    [stage, '--tag', 'v1.0.0', '--out', join(tmpdir(), 'unused-releases')],
    { encoding: 'utf8' }
  )
  assert.equal(result.status, 1)
  assert.match(result.stderr, /--repository are required/)
})
