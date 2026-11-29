import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'

import {
  BUILDS_DIR,
  KEEP_MS,
  currentBuildDir,
  newBuildDir,
  publishBuild,
  pruneBuilds,
} from './publish.mjs'

const temps = []
after(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true })
})

function tempPkg() {
  const dir = mkdtempSync(join(tmpdir(), 'publish-'))
  temps.push(dir)
  return dir
}

const info = (builtAt) => ({
  package: 'mcp',
  commit: 'a'.repeat(40),
  dirty: false,
  sourceHash: 'b'.repeat(64),
  builtAt,
})

/** A build whose entry lazily imports a chunk, like the tsup bundle. */
function fakeBuild(pkg, label, at) {
  const dir = newBuildDir(pkg, new Date(at))
  writeFileSync(
    join(dir, 'index.js'),
    `export const load = () => import('./chunk.js')\n`
  )
  writeFileSync(join(dir, 'chunk.js'), `export const label = '${label}'\n`)
  return dir
}

test('publishing swaps dist to the new build in one step', () => {
  const pkg = tempPkg()
  const first = fakeBuild(pkg, 'one', 1_000)
  publishBuild(pkg, first, info('one'))
  assert.ok(lstatSync(join(pkg, 'dist')).isSymbolicLink())
  assert.equal(currentBuildDir(pkg), readdirSync(join(pkg, BUILDS_DIR))[0])
  assert.equal(
    JSON.parse(readFileSync(join(pkg, 'dist', 'build-info.json'), 'utf8'))
      .builtAt,
    'one'
  )

  const second = fakeBuild(pkg, 'two', 2_000)
  publishBuild(pkg, second, info('two'))
  assert.equal(realpathSync(join(pkg, 'dist')), realpathSync(second))
  // The earlier build is untouched, so its running servers keep their files.
  assert.ok(existsSync(join(first, 'chunk.js')))
  assert.ok(!readdirSync(pkg).some((name) => name.startsWith('.dist-')))
})

test('a running server keeps loading its own build after a publish', () => {
  const pkg = tempPkg()
  publishBuild(pkg, fakeBuild(pkg, 'one', 1_000), info('one'))
  // The child loads dist/index.js, a newer build is published, then the child
  // imports its lazy chunk: it must get its own build's chunk.
  const script = `
    const entry = process.argv[1]
    const { load } = await import(entry)
    process.stdout.write('ready\\n')
    await new Promise((resolve) => process.stdin.once('data', resolve))
    const { label } = await load()
    process.stdout.write(label + '\\n')
  `
  const publishNext = `
    import { publishBuild, newBuildDir } from ${JSON.stringify(
      new URL('./publish.mjs', import.meta.url).href
    )}
    import { writeFileSync } from 'node:fs'
    import { join } from 'node:path'
    const pkg = ${JSON.stringify(pkg)}
    const dir = newBuildDir(pkg, new Date(2000))
    writeFileSync(join(dir, 'index.js'), "export const load = () => import('./chunk.js')\\n")
    writeFileSync(join(dir, 'chunk.js'), "export const label = 'two'\\n")
    publishBuild(pkg, dir, { builtAt: 'two' })
  `
  // Run the server and the publish in sequence within one shell so the
  // publish happens between the server's start and its lazy import.
  const result = spawnSync(
    'bash',
    [
      '-c',
      `coproc SERVER { node --input-type=module -e "$1" "$2"; }
       read -r line <&"\${SERVER[0]}"
       node --input-type=module -e "$3"
       echo go >&"\${SERVER[1]}"
       read -r label <&"\${SERVER[0]}"
       echo "$line $label"`,
      'publish-test',
      script,
      join(pkg, 'dist', 'index.js'),
      publishNext,
    ],
    { encoding: 'utf8', timeout: 20_000 }
  )
  assert.equal(result.stdout.trim(), 'ready one', result.stderr)
  assert.equal(
    JSON.parse(readFileSync(join(pkg, 'dist', 'build-info.json'), 'utf8'))
      .builtAt,
    'two'
  )
})

test('a legacy dist directory is kept as a build, not deleted', () => {
  const pkg = tempPkg()
  mkdirSync(join(pkg, 'dist'))
  writeFileSync(join(pkg, 'dist', 'index.js'), 'legacy')
  publishBuild(pkg, fakeBuild(pkg, 'one', 1_000), info('one'), 5)
  assert.ok(lstatSync(join(pkg, 'dist')).isSymbolicLink())
  assert.equal(
    readFileSync(join(pkg, BUILDS_DIR, 'legacy-5', 'index.js'), 'utf8'),
    'legacy'
  )
})

test('pruning keeps the current build, the previous one and recent ones', () => {
  const pkg = tempPkg()
  const now = Date.now()
  const builds = [1, 2, 3, 4].map((n) => {
    const dir = fakeBuild(pkg, String(n), n * 1_000)
    const age = (n === 4 ? 1 : 10) * KEEP_MS
    const at = new Date(now - age + n * 1_000)
    utimesSync(dir, at, at)
    return dir
  })
  publishBuild(pkg, builds[0], info('1'))
  const at = new Date(now - 10 * KEEP_MS)
  utimesSync(builds[0], at, at)
  const removed = pruneBuilds(pkg, now)
  // Kept: builds[0] (current), builds[3] (newest other, also recent).
  // builds[2] is the newest non-current old build after builds[3]: removed.
  assert.deepEqual(
    removed.sort(),
    [builds[1], builds[2]].map((dir) => dir.split('/').pop()).sort()
  )
  assert.ok(existsSync(builds[0]))
  assert.ok(existsSync(builds[3]))
})
