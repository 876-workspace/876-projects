import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const scratch = mkdtempSync(resolve(tmpdir(), 'projects-sdk-package-'))
const tarball = resolve(scratch, 'projects-sdk.tgz')
const excluded =
  /\.(?:test|spec)\.[^/]+$|\/(?:__tests__|__fixtures__|fixtures|test)\/|\/(?:test-credential|test-helpers|testing)\.[^/]+$/
const run = (command, args, cwd = root, env = process.env) =>
  execFileSync(command, args, {
    cwd,
    env,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  })
const packedText = (path) => run('tar', ['-xOf', tarball, 'package/' + path])

// Serialized into a temporary consumer so imports resolve from the packed install.
async function externalConsumer(policy) {
  const assert = (await import('node:assert/strict')).default
  const sdk = await import('@876/projects')
  const { PROJECTS_PRODUCT_MANIFEST } = await import('@876/projects/product')
  const { createProjectsSessionClient } = await import('@876/projects/session')
  const { createProjectsOperatorClient } =
    await import('@876/projects/operator')
  const { createProjectsIntegrationClient } =
    await import('@876/projects/integration')
  for (const subpath of [
    ...policy.runtimeNeutral,
    ...policy.nodeUtilities,
  ].filter((path) => !path.includes('*')))
    await import('@876/projects' + (subpath === '.' ? '' : subpath.slice(1)))
  assert.equal(PROJECTS_PRODUCT_MANIFEST.key, 'projects')
  assert.equal(typeof sdk.createProjectsClient, 'function')
  assert.equal('create876ProjectsClient' in sdk, false)
  assert.equal(
    typeof createProjectsSessionClient({
      baseUrl: '/api',
      accessToken: 'session',
    }).issues.list,
    'function'
  )
  const credential = {
    headersFor: async () => ({
      data: { 'x-test-credential': 'test' },
      error: null,
    }),
  }
  assert.equal(
    typeof createProjectsOperatorClient({
      baseUrl: 'https://projects.invalid',
      credential,
    }).projects.list,
    'function'
  )
  assert.equal(
    typeof createProjectsIntegrationClient({
      baseUrl: 'https://projects.invalid',
      credential,
    }).webhookEndpoints.list,
    'function'
  )
  assert.throws(
    () => sdk.createProjectsClient({ baseUrl: '' }),
    /baseUrl is required/
  )
  const calls = []
  const client = sdk.createProjectsClient({
    baseUrl: 'https://projects.invalid',
    credential,
    fetch: async (url) => {
      calls.push(url)
      return Response.json({
        data: null,
        error: {
          code: 'verification/expected',
          message: 'Expected test response',
        },
      })
    },
  })
  const result = await client.tenants.retrieve('org_test')
  assert.equal(result.error.code, 'verification/expected')
  assert.equal(calls.length, 1)
  assert.equal(calls[0], 'https://projects.invalid/v1/tenants/org_test')
}

try {
  // Only the SDK prepack build runs; no deployment, migration or seed script.
  console.log('Building and packing Projects SDK...')
  run('pnpm', ['--dir', resolve(root, 'sdk'), 'pack', '--out', tarball])
  const entries = run('tar', ['-tzf', tarball]).trim().split('\n')
  const files = new Set(entries)
  assert(
    entries.length > 100,
    'Pack inspection must find actual package files.'
  )
  assert.deepEqual(
    entries.filter((path) => excluded.test(path)),
    [],
    'Test/fixture helpers leaked into package.'
  )
  const manifest = JSON.parse(packedText('package.json'))
  const policy = JSON.parse(packedText('public-exports.json'))
  const classified = [
    ...policy.runtimeNeutral,
    ...policy.nodeUtilities,
    ...policy.transitionalHosted.exports,
  ]
  assert.equal(
    new Set(classified).size,
    classified.length,
    'Duplicate export classification.'
  )
  assert.deepEqual(
    classified.toSorted(),
    Object.keys(manifest.exports).toSorted(),
    'Unclassified package export.'
  )
  assert.deepEqual(
    ['dependencies', 'peerDependencies', 'optionalDependencies'].flatMap(
      (field) =>
        Object.keys(manifest[field] ?? {}).filter((name) =>
          name.startsWith('@876/')
        )
    ),
    [],
    'Private runtime dependency.'
  )
  assert.equal(manifest.name, '@876/projects')

  for (const [subpath, conditions] of Object.entries(manifest.exports)) {
    for (const [condition, target] of Object.entries(conditions)) {
      assert.equal(typeof target, 'string')
      assert(
        target.startsWith('./') && !target.includes('../'),
        'Unsafe export target.'
      )
      const packed = 'package/' + target.slice(2)
      if (packed.includes('*')) {
        const [prefix, suffix] = packed.split('*')
        assert(
          entries.some(
            (path) => path.startsWith(prefix) && path.endsWith(suffix)
          ),
          subpath + ' ' + condition + ' has no packed targets.'
        )
      } else {
        assert(
          files.has(packed),
          subpath + ' ' + condition + ' is missing from package: ' + target
        )
      }
    }
  }
  for (const [subpath, approved] of Object.entries(policy.wildcardSources)) {
    const target = manifest.exports[subpath]['projects-source'].slice(2)
    const [prefix, suffix] = target.split('*')
    const actual = entries
      .map((path) => path.replace(/^package\//, ''))
      .filter((path) => path.startsWith(prefix) && path.endsWith(suffix))
      .toSorted()
    assert.deepEqual(
      actual,
      approved,
      'Packed wildcard source differs from approved surface: ' + subpath
    )
  }

  const consumer = resolve(scratch, 'consumer')
  console.log('Artifact policy passed; installing isolated tarball consumer...')
  mkdirSync(consumer)
  writeFileSync(
    resolve(consumer, 'package.json'),
    JSON.stringify({
      private: true,
      type: 'module',
      dependencies: { '@876/projects': 'file:' + tarball },
    })
  )
  const emptyConfig = resolve(scratch, 'empty.npmrc')
  writeFileSync(emptyConfig, '')
  const env = { ...process.env, NPM_CONFIG_USERCONFIG: emptyConfig }
  run(
    'pnpm',
    [
      'install',
      '--ignore-scripts',
      '--config.autoInstallPeers=false',
      '--registry=https://registry.npmjs.org/',
    ],
    consumer,
    env
  )
  const smokePath = resolve(consumer, 'smoke.mjs')
  writeFileSync(
    smokePath,
    '(' + externalConsumer.toString() + ')(' + JSON.stringify(policy) + ')'
  )
  console.log(
    'Checking compiled ESM and TypeScript source-condition imports...'
  )
  run(process.execPath, [smokePath], consumer, env)
  // Source conditions need a TypeScript-aware host, just like repository tooling.
  run(
    'pnpm',
    ['exec', 'tsx', '--conditions=projects-source', smokePath],
    root,
    env
  )
  console.log(
    'SDK package verified: ' +
      entries.length +
      ' files; ' +
      classified.length +
      ' classified exports; external ESM and source-condition consumers passed.'
  )
} finally {
  rmSync(scratch, { recursive: true, force: true })
}
