import { execFile } from 'node:child_process'
import { matchesGlob } from 'node:path'
import { promisify } from 'node:util'

import { nonInteractiveGitEnv } from './git-env.js'

const run = promisify(execFile)
const GIT_TIMEOUT_MS = 5000

export type Baseline = {
  root: string
  head: string | null
  /** Paths that were already dirty, with the hash of their content. */
  dirty: Record<string, string>
}

async function git(cwd: string, args: string[]): Promise<string> {
  return (
    await run('git', args, {
      cwd,
      timeout: GIT_TIMEOUT_MS,
      maxBuffer: 16 * 1024 * 1024,
      env: nonInteractiveGitEnv(),
    })
  ).stdout
}

/** Paths from `git status --porcelain=v1 -z` (renames list both sides). */
function statusPaths(output: string): string[] {
  const parts = output.split('\0').filter(Boolean)
  const paths: string[] = []
  for (let index = 0; index < parts.length; index++) {
    const entry = parts[index]!
    paths.push(entry.slice(3))
    if (entry[0] === 'R' || entry[0] === 'C') {
      const original = parts[++index]
      if (original) paths.push(original)
    }
  }
  return paths
}

async function dirtyHashes(root: string): Promise<Record<string, string>> {
  const dirty: Record<string, string> = {}
  for (const path of statusPaths(
    await git(root, ['status', '--porcelain=v1', '-z', '--untracked-files=all'])
  )) {
    dirty[path] = await git(root, ['hash-object', '--', path]).then(
      (hash) => hash.trim(),
      () => 'deleted'
    )
  }
  return dirty
}

/** Git state at first sight; null outside a git work tree or on any failure. */
export async function captureBaseline(cwd: string): Promise<Baseline | null> {
  try {
    const root = (await git(cwd, ['rev-parse', '--show-toplevel'])).trim()
    const head = await git(root, ['rev-parse', '--verify', 'HEAD']).then(
      (value) => value.trim(),
      () => null
    )
    return { root, head, dirty: await dirtyHashes(root) }
  } catch {
    return null
  }
}

export async function remoteUrl(root: string): Promise<string | null> {
  return git(root, ['remote', 'get-url', 'origin']).then(
    (output) => output.trim() || null,
    () => null
  )
}

export type Changes = { paths: string[]; diffStat: string }

/** Paths changed since the baseline, excluding dirt that existed before it. */
export async function changesSince(baseline: Baseline): Promise<Changes> {
  const current = await dirtyHashes(baseline.root)
  const paths = new Set(
    Object.entries(current)
      .filter(([path, hash]) => baseline.dirty[path] !== hash)
      .map(([path]) => path)
  )
  for (const path of Object.keys(baseline.dirty))
    if (!(path in current)) paths.add(path)
  if (baseline.head) {
    const committed = await git(baseline.root, [
      'diff',
      '--name-only',
      '-z',
      baseline.head,
      'HEAD',
    ]).catch(() => '')
    for (const path of committed.split('\0').filter(Boolean)) paths.add(path)
  }
  const changed = [...paths].sort()
  if (changed.length === 0) return { paths: [], diffStat: '' }
  const diffStat = baseline.head
    ? await git(baseline.root, [
        'diff',
        '--stat',
        baseline.head,
        '--',
        ...changed,
      ]).catch(() => '')
    : ''
  return { paths: changed, diffStat: diffStat.trim() }
}

export type ScopeCheck = {
  inScope: string[]
  outsideScope: string[]
  forbidden: string[]
}

const normalize = (path: string) =>
  path.replace(/^\.\//, '').replace(/^\/+/, '').replace(/\/+$/, '')

/** A Brief path matches the file itself, a directory prefix or a glob. */
function matches(path: string, pattern: string): boolean {
  const scope = normalize(pattern)
  return (
    path === scope || path.startsWith(`${scope}/`) || matchesGlob(path, scope)
  )
}

export function checkScope(
  paths: string[],
  scopePaths: readonly string[],
  forbiddenPaths: readonly string[]
): ScopeCheck {
  const forbidden = paths.filter((path) =>
    forbiddenPaths.some((pattern) => matches(path, pattern))
  )
  const outsideScope =
    scopePaths.length === 0
      ? []
      : paths.filter(
          (path) => !scopePaths.some((pattern) => matches(path, pattern))
        )
  return {
    inScope: paths.filter((path) => !outsideScope.includes(path)),
    outsideScope,
    forbidden,
  }
}
