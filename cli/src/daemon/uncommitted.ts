import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { normalizeRepository } from '@876/projects/repository-identity'
import type { CheckoutReport } from '@876/projects'

/** Runs git in `cwd`; undefined when it fails or takes too long. */
export type GitRunner = (
  cwd: string,
  args: readonly string[]
) => Promise<string | undefined>

export const GIT_TIMEOUT_MS = 3000
const MAX_CHECKOUTS = 40
const MAX_PATHS = 500

export const execGit: GitRunner = (cwd, args) =>
  new Promise((resolve) => {
    execFile(
      'git',
      [...args],
      {
        cwd,
        timeout: GIT_TIMEOUT_MS,
        maxBuffer: 8 * 1024 * 1024,
        // Reading status must never take the index lock another agent needs.
        env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' },
      },
      (error, stdout) => resolve(error ? undefined : stdout)
    )
  })

/** A checkout is named by a hash of its path; the path itself never leaves the machine. */
export const checkoutKey = (path: string): string =>
  createHash('sha256').update(path).digest('hex').slice(0, 16)

/** Paths from `git status --porcelain=v1 -z`: both sides of a rename or copy count as changed. */
export function parseStatusZ(output: string): string[] {
  const tokens = output.split('\0')
  const paths = new Set<string>()
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]!
    if (token.length < 4) continue
    const status = token.slice(0, 2)
    paths.add(token.slice(3))
    if (status[0] === 'R' || status[0] === 'C') {
      const original = tokens[index + 1]
      if (original) paths.add(original)
      index += 1
    }
  }
  return [...paths].sort()
}

/** Working trees of the repository at `root`: the checkout itself and its linked worktrees. */
export async function listWorktrees(
  git: GitRunner,
  root: string
): Promise<string[]> {
  const out = await git(root, ['worktree', 'list', '--porcelain'])
  const trees = (out ?? '')
    .split('\n')
    .filter((line) => line.startsWith('worktree '))
    .map((line) => line.slice('worktree '.length))
  return trees.length ? trees : [root]
}

export type ProcessCwd = {
  cwd: string | null
  executionId: string | null
}

/** Each process counts for the deepest checkout its cwd is inside. */
export function attributeSessions(
  checkouts: readonly string[],
  processes: readonly ProcessCwd[]
): Map<string, string> {
  const owner = new Map<string, string>()
  for (const process of processes) {
    if (!process.cwd || !process.executionId) continue
    const best = checkouts
      .filter(
        (path) => process.cwd === path || process.cwd!.startsWith(`${path}/`)
      )
      .sort((a, b) => b.length - a.length)[0]
    if (best && !owner.has(best)) owner.set(best, process.executionId)
  }
  return owner
}

/**
 * Reports each managed checkout that has uncommitted changes: repository,
 * branch, the changed paths (never content) and the session working in it, or
 * none when unattributed. Clean checkouts and checkouts without an origin
 * remote are left out.
 */
export async function collectCheckoutReports(input: {
  roots: readonly string[]
  processes: readonly ProcessCwd[]
  git?: GitRunner
}): Promise<CheckoutReport[]> {
  const git = input.git ?? execGit
  const trees = new Set<string>()
  for (const root of input.roots) {
    for (const tree of await listWorktrees(git, root)) trees.add(tree)
    if (trees.size >= MAX_CHECKOUTS) break
  }
  const list = [...trees].slice(0, MAX_CHECKOUTS)
  const owners = attributeSessions(list, input.processes)
  const reports: CheckoutReport[] = []
  for (const path of list) {
    const status = await git(path, [
      'status',
      '--porcelain=v1',
      '-z',
      '--untracked-files=normal',
    ])
    const paths = parseStatusZ(status ?? '').slice(0, MAX_PATHS)
    if (paths.length === 0) continue
    const remote = (await git(path, ['remote', 'get-url', 'origin']))?.trim()
    const repository = remote ? normalizeRepository(remote) : ''
    if (!repository) continue
    const branch = (await git(path, ['rev-parse', '--abbrev-ref', 'HEAD']))?.trim()
    reports.push({
      checkout: checkoutKey(path),
      repository,
      branch: branch && branch !== 'HEAD' ? branch : null,
      executionId: owners.get(path) ?? null,
      paths,
    })
  }
  return reports
}

/** Stable text of a report set, to send only on change. */
export const reportSignature = (reports: readonly CheckoutReport[]): string =>
  JSON.stringify(
    [...reports].sort((a, b) => a.checkout.localeCompare(b.checkout))
  )
