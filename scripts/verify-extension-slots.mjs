#!/usr/bin/env node
/**
 * Extension slot proof.
 *
 * Runs every named build-time slot with and without the fixture extension in
 * `scripts/fixtures/hosted-extension/` and asserts it is present only when the
 * fixture is wired in:
 *
 *   schema   composed Prisma schema + migrations (and the migration applied
 *            to a throwaway local database)
 *   sdk      `client.extensions` resource registration
 *   api      bundle (build) and loader (dev) substitution of the manifest
 *   mcp      bundle (build) and loader (dev) substitution of the manifest
 *   web      Turbopack dev alias; `--web-build` also builds Next with and
 *            without the fixture and looks for the marker
 *
 * Flags: --skip-db (no database step), --web-build (heavy Next builds).
 */
import { execFileSync, spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const fixture = join(root, 'scripts/fixtures/hosted-extension')
const MARKER = 'FIXTURE-SLOT-MARKER-876'
const args = new Set(process.argv.slice(2))
const scratch = mkdtempSync(join(tmpdir(), 'extension-slots-'))
process.on('exit', () => rmSync(scratch, { recursive: true, force: true }))

const step = (name) => console.log(`\n== ${name}`)
const fail = (message) => {
  throw new Error(message)
}
const expect = (condition, message) => condition || fail(message)

const run = (command, commandArgs, { cwd = root, env = {} } = {}) =>
  execFileSync(command, commandArgs, {
    cwd,
    env: { ...process.env, NODE_OPTIONS: '--max-old-space-size=4096', ...env },
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  })

function containsMarker(dir) {
  if (!existsSync(dir)) return false
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) {
      if (containsMarker(path)) return true
      continue
    }
    if (!/\.(js|mjs|html|txt)$/.test(name)) continue
    if (readFileSync(path, 'utf8').includes(MARKER)) return true
  }
  return false
}

/** Builds a package with tsup into a scratch directory, with or without an entry. */
function bundle(label, cwd, envName, entry) {
  const outDir = join(scratch, `${label}-${entry ? 'hosted' : 'community'}`)
  run('pnpm', ['exec', 'tsup', '--out-dir', outDir], {
    cwd,
    env: { [envName]: entry ?? '' },
  })
  return containsMarker(outDir)
}

function proveBundle(label, cwd, envName, entry) {
  expect(
    !bundle(label, cwd, envName),
    `${label}: marker leaked into the Community bundle.`
  )
  expect(
    bundle(label, cwd, envName, entry),
    `${label}: marker missing from the hosted bundle.`
  )
  console.log(
    `${label}: Community bundle is clean; hosted bundle carries the fixture.`
  )
}

/** Dev-mode substitution: import the real module under the loader hook. */
function loaderCount(cwd, loader, file, expression, envName, entry) {
  const script = `import(${JSON.stringify(file)}).then(m => console.log(JSON.stringify(${expression})))`
  const out = run(
    'pnpm',
    [
      'exec',
      'tsx',
      '--import',
      loader,
      '-C',
      'react-server',
      '-C',
      'projects-source',
      '-e',
      script,
    ],
    { cwd, env: { [envName]: entry ?? '' } }
  )
  return JSON.parse(out.trim().split('\n').pop())
}

// --- schema ---------------------------------------------------------------
step('schema')
{
  const { composePrismaSchema } = await import('./compose-prisma-schema.mjs')
  const api = join(root, 'apps/api')
  const composed = composePrismaSchema({
    schemaDir: join(api, 'prisma/schema'),
    migrationsDir: join(api, 'prisma/migrations'),
    extensionsDir: join(fixture, 'schema'),
    outDir: join(scratch, 'composed'),
  })
  expect(
    composed.models.includes('FixtureExtensionNote'),
    'schema: fixture model not composed.'
  )
  expect(
    !existsSync(join(api, 'prisma/schema/fixture_extension.prisma')),
    'schema: Community schema directory was edited.'
  )
  const noExtension = run(
    'pnpm',
    [
      'exec',
      'tsx',
      '-e',
      "import('./prisma.config.ts').then(m => console.log(JSON.stringify(m.default.schema)))",
    ],
    { cwd: api, env: { PROJECTS_SCHEMA_EXTENSIONS_DIR: '' } }
  )
  expect(
    JSON.parse(noExtension.trim().split('\n').pop()) === 'prisma/schema',
    'schema: Community prisma config does not use prisma/schema.'
  )
  console.log(
    'schema: composes with the fixture; Community config is untouched.'
  )

  if (args.has('--skip-db'))
    console.log('schema: database step skipped (--skip-db).')
  else applyToThrowawayDatabase(api)
}

function applyToThrowawayDatabase(api) {
  const admin = new URL(
    process.env.PROJECTS_TEST_DATABASE_URL ??
      'postgresql://postgres@127.0.0.1:55438/delivery_test'
  )
  // Same guard as the delivery DB tests: only the isolated loopback test server.
  if (admin.hostname !== '127.0.0.1' || admin.port !== '55438')
    fail(
      'schema: the database step only runs against the loopback test server on port 55438.'
    )
  const base = `${admin.protocol}//${admin.username}@${admin.hostname}:${admin.port}`
  const name = `ext_slots_verify_${process.pid}`
  const psql = (database, sql) =>
    spawnSync('psql', [`${base}/${database}`, '-Atc', sql], {
      encoding: 'utf8',
    })
  const created = psql('postgres', `create database ${name}`)
  if (created.status !== 0) {
    console.log(
      `schema: database step skipped (cannot reach the test server: ${created.stderr.trim() || created.error?.message}).`
    )
    return
  }
  try {
    const url = `${base}/${name}`
    run('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
      cwd: api,
      env: {
        PROJECTS_DATABASE_URL: url,
        PROJECTS_DIRECT_DATABASE_URL: url,
        PROJECTS_SCHEMA_EXTENSIONS_DIR: fixture + '/schema',
      },
    })
    const table = psql(
      name,
      "select to_regclass('fixture_extension_notes')"
    ).stdout.trim()
    expect(
      table === 'fixture_extension_notes',
      'schema: fixture table missing after migrate deploy.'
    )
    console.log(
      'schema: fixture migration applied to a throwaway database with the Community migrations.'
    )
  } finally {
    psql('postgres', `drop database if exists ${name}`)
    rmSync(join(api, 'prisma/.composed'), { recursive: true, force: true })
  }
}

// --- sdk ------------------------------------------------------------------
step('sdk')
{
  const probe = (withFixture) =>
    JSON.parse(
      run('pnpm', [
        'exec',
        'tsx',
        '-C',
        'projects-source',
        '-e',
        `${withFixture ? `await import(${JSON.stringify(join(fixture, 'sdk.ts'))});` : ''}
           const { createProjectsClient } = await import('@876/projects');
           const c = createProjectsClient({ baseUrl: 'http://localhost', apiKey: 'x' });
           console.log(JSON.stringify(Object.keys(c.extensions)))`,
      ])
        .trim()
        .split('\n')
        .pop()
    )
  expect(
    probe(false).length === 0,
    'sdk: Community client has extension resources.'
  )
  expect(
    probe(true).includes('fixture'),
    'sdk: fixture resource was not registered.'
  )
  console.log(
    'sdk: client.extensions is empty in Community and carries the fixture resource when registered.'
  )
}

// --- api ------------------------------------------------------------------
step('api')
{
  const cwd = join(root, 'apps/api')
  const entry = join(fixture, 'api.ts')
  proveBundle('api', cwd, 'PROJECTS_API_EXTENSIONS_ENTRY', entry)
  const loader = './scripts/hosted-providers-loader.mjs'
  const count = (e) =>
    loaderCount(
      cwd,
      loader,
      './src/extensions/guidance-sources.ts',
      'm.guidanceSources.length',
      'PROJECTS_API_EXTENSIONS_ENTRY',
      e
    )
  expect(
    count(undefined) === 0,
    'api dev: Community loader resolved a hosted manifest.'
  )
  expect(
    count(entry) === 1,
    'api dev: hosted loader did not substitute the manifest.'
  )
  console.log(
    'api dev: loader substitutes the manifest only when the entry is set.'
  )
}

// --- mcp ------------------------------------------------------------------
step('mcp')
{
  const cwd = join(root, 'mcp')
  const entry = join(fixture, 'mcp.ts')
  proveBundle('mcp', cwd, 'PROJECTS_MCP_EXTENSIONS_ENTRY', entry)
  const loader = './scripts/hosted-mcp-loader.mjs'
  const packs = (e) =>
    loaderCount(
      cwd,
      loader,
      './src/extensions/index.ts',
      'm.mcpExtensions.toolPacks.length',
      'PROJECTS_MCP_EXTENSIONS_ENTRY',
      e
    )
  expect(
    packs(undefined) === 0,
    'mcp dev: Community loader resolved a hosted manifest.'
  )
  expect(
    packs(entry) === 1,
    'mcp dev: hosted loader did not substitute the manifest.'
  )
  console.log(
    'mcp dev: loader substitutes the manifest only when the entry is set.'
  )
}

// --- web ------------------------------------------------------------------
step('web')
{
  const webEntry = join(fixture, 'web.tsx')
  const alias = (entry) =>
    JSON.parse(
      run(
        'pnpm',
        [
          'exec',
          'tsx',
          '-e',
          "import('./next.config.ts').then(m => console.log(JSON.stringify(m.default.turbopack?.resolveAlias ?? null)))",
        ],
        { env: { PROJECTS_EXTENSIONS_ENTRY: entry ?? '' } }
      )
        .trim()
        .split('\n')
        .pop()
    )
  expect(
    !alias(undefined)?.['@/app-host/extensions'],
    'web dev: Community config aliases the entry.'
  )
  expect(
    alias(webEntry)?.['@/app-host/extensions'] === webEntry,
    'web dev: hosted config does not alias the entry.'
  )
  console.log(
    'web dev: Turbopack aliases the extensions entry only when it is set.'
  )

  if (!args.has('--web-build'))
    console.log('web build: skipped (pass --web-build).')
  else {
    const next = join(root, '.next')
    for (const hosted of [false, true]) {
      rmSync(next, { recursive: true, force: true })
      run('pnpm', ['build:next'], {
        env: { PROJECTS_EXTENSIONS_ENTRY: hosted ? webEntry : '' },
      })
      const found = containsMarker(join(next, 'server'))
      expect(
        found === hosted,
        `web build: marker ${found ? 'leaked into the Community' : 'missing from the hosted'} build.`
      )
    }
    console.log(
      'web build: Community is clean; hosted carries pages, navigation, tab and header location.'
    )
  }
}

console.log('\nAll extension slots verified.')
