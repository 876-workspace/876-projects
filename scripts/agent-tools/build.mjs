#!/usr/bin/env node
// Builds the prebuilt agent tools (CLI and MCP bundles) that harness hooks and
// the MCP launcher run. DTS is off and the heap is bounded, because the
// declaration step OOMs the 7 GB host. Each bundle is built into dist.next and
// its files are renamed into dist one by one (chunks first, entry points and
// build-info.json last), so running processes keep the chunks they loaded and
// a concurrent start never sees a deleted or half-written build. Nothing
// else in the repo compiles code at runtime; this is the only build path.
import { spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

import { recordBuild, refreshRecordFile } from './refresh-record.mjs'

const repoDir = resolve(import.meta.dirname, '..', '..')
const MAX_OLD_SPACE_MB = 3072
const PACKAGES = ['cli', 'mcp']

// One implementation of the source hash: the SDK module, loaded through
// Node's type stripping (it only imports node built-ins).
const provenance = await import(
  pathToFileURL(
    join(repoDir, 'sdk', 'src', 'agent-tools', 'build-provenance.ts')
  ).href
)

function fail(message) {
  for (const pkg of PACKAGES)
    rmSync(join(repoDir, pkg, 'dist.next'), { recursive: true, force: true })
  console.error(`agent-tools:build failed: ${message}`)
  process.exit(1)
}

function buildBundle(pkg) {
  const pkgDir = join(repoDir, pkg)
  const tsup = join(pkgDir, 'node_modules', '.bin', 'tsup')
  if (!existsSync(tsup))
    fail(`${tsup} not found; run pnpm install in ${repoDir} first`)
  console.log(
    `agent-tools:build ${pkg}: tsup (DTS off, heap ${MAX_OLD_SPACE_MB} MB)`
  )
  const result = spawnSync(tsup, ['--out-dir', 'dist.next'], {
    cwd: pkgDir,
    stdio: 'inherit',
    env: {
      ...process.env,
      AGENT_TOOLS_DTS: '0',
      NODE_OPTIONS:
        `${process.env.NODE_OPTIONS ?? ''} --max-old-space-size=${MAX_OLD_SPACE_MB}`.trim(),
    },
  })
  if (result.error) fail(`${pkg}: ${result.error.message}`)
  if (result.status !== 0)
    fail(
      `${pkg}: tsup exited with ${result.status ?? `signal ${result.signal}`}`
    )
}

function smoke(pkg, args, allowedStatuses = [0]) {
  const command = `node ${args.map((arg) => (arg.includes('\n') ? '<daemon import validation>' : arg)).join(' ')}`
  console.log(`agent-tools:build ${pkg}: smoke ${command}`)
  const result = spawnSync(process.execPath, args, {
    cwd: join(repoDir, pkg),
    input: '{}\n',
    encoding: 'utf8',
    timeout: 5000,
    killSignal: 'SIGKILL',
  })
  if (
    result.error ||
    result.signal ||
    /Dynamic require of|ERR_MODULE_NOT_FOUND|SyntaxError|ReferenceError/.test(
      result.stderr ?? ''
    ) ||
    (allowedStatuses && !allowedStatuses.includes(result.status))
  )
    fail(
      `${pkg}: smoke ${command}: ${result.error?.message ?? `exit ${result.status ?? result.signal}`}\n${result.stderr ?? ''}`
    )
}

function smokeBundle(pkg) {
  if (pkg === 'cli') {
    // The CLI's usage path currently returns 2, including for --help.
    smoke(pkg, ['dist.next/cli.js', '--help'], [0, 2])
    // Missing login/API state is allowed; loader errors and timeouts are not.
    smoke(pkg, ['dist.next/cli.js', 'hook', 'claude-code', 'Stop'], null)
    // daemon.js always runs the daemon, ignoring --help. Link its static
    // imports without evaluating its top-level code or starting a service.
    smoke(pkg, [
      '--experimental-vm-modules',
      '--input-type=module',
      '-e',
      `
import { readFileSync } from 'node:fs'
import { createRequire, isBuiltin } from 'node:module'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { SourceTextModule, SyntheticModule } from 'node:vm'
const entry = pathToFileURL(resolve('dist.next/daemon.js'))
const require = createRequire(entry)
const module = new SourceTextModule(readFileSync(entry, 'utf8'), {
  identifier: entry.href,
})
await module.link(async (specifier) => {
  const namespace = await import(isBuiltin(specifier)
    ? specifier
    : pathToFileURL(require.resolve(specifier)).href)
  return new SyntheticModule(Object.keys(namespace), function () {
    for (const name of Object.keys(namespace)) this.setExport(name, namespace[name])
  })
})
`,
    ])
  } else {
    // Imports the full server graph, then exits before config/auth/network.
    smoke(pkg, [
      '--conditions=react-server',
      'dist.next/index.js',
      '--build-info',
    ])
  }
}

// Chunks, then source maps, then entry points; build-info.json is written last.
function publishOrder(name) {
  if (name.startsWith('chunk-') && !name.endsWith('.map')) return 0
  if (name.endsWith('.map')) return 1
  return 2
}

function publish(pkg, info) {
  const pkgDir = join(repoDir, pkg)
  const next = join(pkgDir, 'dist.next')
  const dist = join(pkgDir, 'dist')
  writeFileSync(
    join(next, 'build-info.json'),
    `${JSON.stringify(info, null, 2)}\n`
  )
  mkdirSync(dist, { recursive: true })
  const names = readdirSync(next)
    .filter((name) => name !== 'build-info.json')
    .sort((a, b) => publishOrder(a) - publishOrder(b) || a.localeCompare(b))
  for (const name of [...names, 'build-info.json'])
    renameSync(join(next, name), join(dist, name))
  rmSync(next, { recursive: true, force: true })
}

for (const pkg of PACKAGES)
  rmSync(join(repoDir, pkg, 'dist.next'), { recursive: true, force: true })

const sources = {}
try {
  // Hash each bundle's source state just before its build, so an edit made
  // while a build runs shows up as stale.
  for (const pkg of PACKAGES) {
    sources[pkg] = provenance.readSourceState(repoDir)
    buildBundle(pkg)
    smokeBundle(pkg)
  }
} catch (error) {
  fail(error instanceof Error ? error.message : String(error))
}

try {
  for (const pkg of PACKAGES)
    publish(pkg, {
      package: pkg,
      commit: sources[pkg].commit,
      dirty: sources[pkg].dirty,
      sourceHash: sources[pkg].sourceHash,
      builtAt: new Date().toISOString(),
    })
} catch (error) {
  fail(
    `publishing into dist: ${error instanceof Error ? error.message : error}`
  )
}

for (const pkg of PACKAGES)
  console.log(
    `agent-tools:build ${pkg}: dist/build-info.json ${sources[pkg].sourceHash.slice(0, 12)}${sources[pkg].dirty ? ' (dirty)' : ''}`
  )

// Make a manual build visible to `eight76 daemon status`. Never fails the build.
try {
  recordBuild({ commit: sources.cli.commit, file: refreshRecordFile() })
} catch (error) {
  console.warn(
    `agent-tools:build: could not record the build: ${error instanceof Error ? error.message : error}`
  )
}
