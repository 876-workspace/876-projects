// Atomic publishing of an agent-tools bundle (PROJ-228). Each build lives in
// its own immutable directory under `<pkg>/.builds/`, and `<pkg>/dist` is a
// symlink to the current one. Publishing swaps the symlink with one rename,
// so a process starting `dist/index.js` sees either the old build or the new
// one, never a mix. Node resolves the symlink when it loads a module, so a
// running server keeps importing lazy chunks from its own build directory
// after a newer build is published; nothing is replaced underneath it.
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readlinkSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { basename, join } from 'node:path'

export const BUILDS_DIR = '.builds'

/** Previous builds kept besides the current one, however old. */
export const KEEP_PREVIOUS = 1
/** Older builds are kept this long, for servers still running them. */
export const KEEP_MS = 6 * 60 * 60 * 1000

/** A fresh, empty build directory under `<pkgDir>/.builds/`. */
export function newBuildDir(pkgDir, now = new Date()) {
  const stamp = now.toISOString().replace(/[:.]/g, '-')
  const dir = join(pkgDir, BUILDS_DIR, `${stamp}-${process.pid}`)
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  return dir
}

/** Build directory `dist` points at, or null when dist is not a symlink. */
export function currentBuildDir(pkgDir) {
  const dist = join(pkgDir, 'dist')
  try {
    if (!lstatSync(dist).isSymbolicLink()) return null
  } catch {
    return null
  }
  return basename(readlinkSync(dist))
}

/**
 * Writes build-info.json into `buildDir` and points `<pkgDir>/dist` at it.
 * A legacy real `dist` directory is first moved into `.builds/` (one rename),
 * so servers started from it keep their files too.
 */
export function publishBuild(pkgDir, buildDir, info, now = Date.now()) {
  writeFileSync(
    join(buildDir, 'build-info.json'),
    `${JSON.stringify(info, null, 2)}\n`
  )
  const dist = join(pkgDir, 'dist')
  const builds = join(pkgDir, BUILDS_DIR)
  mkdirSync(builds, { recursive: true })
  let legacy = null
  try {
    legacy = lstatSync(dist).isDirectory() ? dist : null
  } catch {
    legacy = null
  }
  if (legacy) renameSync(dist, join(builds, `legacy-${now}`))
  // dist is a relative link so the checkout can move.
  const link = join(pkgDir, `.dist-${process.pid}-${now}`)
  rmSync(link, { force: true })
  symlinkSync(join(BUILDS_DIR, basename(buildDir)), link, 'dir')
  renameSync(link, dist)
}

/**
 * Removes build directories that are neither current, among the newest
 * {@link KEEP_PREVIOUS} others, nor younger than {@link KEEP_MS}. Returns the
 * names removed. Never throws.
 */
export function pruneBuilds(pkgDir, now = Date.now()) {
  const builds = join(pkgDir, BUILDS_DIR)
  if (!existsSync(builds)) return []
  const current = currentBuildDir(pkgDir)
  const others = readdirSync(builds)
    .filter((name) => name !== current)
    .map((name) => {
      try {
        return { name, mtime: statSync(join(builds, name)).mtimeMs }
      } catch {
        return { name, mtime: 0 }
      }
    })
    .sort((a, b) => b.mtime - a.mtime)
  const removed = []
  for (const [index, entry] of others.entries()) {
    if (index < KEEP_PREVIOUS || now - entry.mtime < KEEP_MS) continue
    try {
      rmSync(join(builds, entry.name), { recursive: true, force: true })
      removed.push(entry.name)
    } catch {
      // A build that cannot be removed now is retried on the next build.
    }
  }
  return removed
}
