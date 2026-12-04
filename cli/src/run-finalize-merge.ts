import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'

import type { RunFinalizeInput } from '@876/projects'
import { daemonPaths } from '@876/projects/agent-daemon'

import {
  mainCheckout,
  parseWorktreeList,
  runGit,
  type Git,
} from './daemon/cleanup.js'
import { Journal } from './daemon/journal.js'

const execFileAsync = promisify(execFile)

export type GhResult = {
  code: number
  stdout: string
  stderr?: string
  /** The `gh` executable was not found. */
  missing?: boolean
}

export type GhRunner = (args: string[]) => Promise<GhResult>

export async function defaultRunGh(args: string[]): Promise<GhResult> {
  try {
    const { stdout } = await execFileAsync('gh', args, {
      timeout: 10_000,
      maxBuffer: 2 * 1024 * 1024,
    })
    return { code: 0, stdout }
  } catch (error) {
    const failure = error as {
      code?: number | string
      stderr?: string
      message?: string
    }
    return {
      code: typeof failure.code === 'number' ? failure.code : 1,
      stdout: '',
      stderr: failure.stderr || failure.message || '',
      missing: failure.code === 'ENOENT',
    }
  }
}

const SHA_PATTERN = /^[0-9a-fA-F]{7,64}$/
// The limits of the finalize input schema.
const MAX_TITLE = 2000
const MAX_BODY = 100_000

export type PullRequestMerge = {
  /** `MERGED` according to `gh`. */
  merged: boolean
  baseBranch: string | null
  headBranch: string | null
  headOid: string | null
  title: string | null
  body: string | null
  /** Present only when the merge commit was found on the fetched base. */
  evidence: NonNullable<RunFinalizeInput['mergeEvidence']> | null
}

function describeGhFailure(result: GhResult): string {
  if (result.missing) return 'gh is not installed or not on PATH'
  const stderr = result.stderr?.trim() ?? ''
  if (
    result.code === 4 ||
    /gh auth login|not logged in|authentication|HTTP 401/i.test(stderr)
  )
    return 'gh is not authenticated (run gh auth login)'
  return `gh pr view failed (${stderr.split(/\r?\n/)[0] || `exit ${result.code}`})`
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null
}

/** A branch name git will not read as an option or a revision expression. */
async function safeBranch(
  git: Git,
  cwd: string,
  value: unknown
): Promise<string | null> {
  const name = text(value)
  if (!name || name.startsWith('-')) return null
  const checked = await git(cwd, ['check-ref-format', `refs/heads/${name}`])
  return checked.code === 0 ? name : null
}

/**
 * Reads the pull request with the orchestrator's `gh` and, when it is merged,
 * proves the merge commit is on the base branch of the current repository.
 * Returns null when `gh` cannot read the pull request; the reason is printed.
 */
export async function readPullRequestMerge(options: {
  prUrl: string
  repoRoot: string
  dryRun: boolean
  print: (line: string) => void
  runGh?: GhRunner
  git?: Git
}): Promise<PullRequestMerge | null> {
  const { prUrl, repoRoot, print } = options
  const git = options.git ?? runGit
  const without = (reason: string) =>
    print(`${reason}; continuing without merge evidence.`)

  const viewed = await (options.runGh ?? defaultRunGh)([
    'pr',
    'view',
    prUrl,
    '--json',
    'state,mergedAt,mergeCommit,baseRefName,headRefName,headRefOid,title,body',
  ])
  if (viewed.code !== 0 || !viewed.stdout) {
    without(describeGhFailure(viewed))
    return null
  }
  let parsed: Record<string, unknown>
  try {
    parsed = JSON.parse(viewed.stdout) as Record<string, unknown>
  } catch {
    without('gh pr view returned unreadable output')
    return null
  }

  const state = text(parsed.state)?.toUpperCase() ?? 'UNKNOWN'
  const headOid = text(parsed.headRefOid)
  const result: PullRequestMerge = {
    merged: state === 'MERGED',
    baseBranch: await safeBranch(git, repoRoot, parsed.baseRefName),
    headBranch: await safeBranch(git, repoRoot, parsed.headRefName),
    headOid: headOid && SHA_PATTERN.test(headOid) ? headOid : null,
    title: text(parsed.title)?.slice(0, MAX_TITLE) ?? null,
    body: text(parsed.body)?.slice(0, MAX_BODY) ?? null,
    evidence: null,
  }
  if (!result.merged) {
    without(`gh reports the pull request as ${state}`)
    return result
  }

  const sha = text(
    (parsed.mergeCommit as { oid?: unknown } | null | undefined)?.oid
  )
  const mergedAtMs = Date.parse(text(parsed.mergedAt) ?? '')
  if (!sha || !SHA_PATTERN.test(sha) || !Number.isFinite(mergedAtMs)) {
    without('gh reports no merge commit or merge time')
    return result
  }
  if (!result.baseBranch) {
    without('gh reports no usable base branch')
    return result
  }
  const base = result.baseBranch
  // A dry run changes nothing, so it checks the base as last fetched.
  if (!options.dryRun) {
    const fetched = await git(repoRoot, [
      'fetch',
      '--quiet',
      'origin',
      `+refs/heads/${base}:refs/remotes/origin/${base}`,
    ])
    if (fetched.code !== 0)
      print(`git fetch origin ${base} failed; checking the last fetched base.`)
  }
  const ancestor = await git(repoRoot, [
    'merge-base',
    '--is-ancestor',
    sha,
    `origin/${base}`,
  ])
  if (ancestor.code !== 0) {
    without(`merge commit ${sha} is not on origin/${base} in this repository`)
    return result
  }
  result.evidence = {
    prUrl,
    state: 'merged',
    mergeCommitSha: sha,
    mergedAt: Math.floor(mergedAtMs / 1000),
    source: 'client-gh',
  }
  return result
}

/** Working directories of workers the local daemon still has running. */
async function runningWorkerCwds(
  homeDir: string,
  ownExecutionIds: ReadonlySet<string>
): Promise<string[]> {
  const state = await new Journal(daemonPaths(homeDir, process.env))
    .load()
    .catch(() => ({ eventSeq: 0, entries: {} }))
  return Object.values(state.entries)
    .filter(
      (entry) =>
        entry.exit === null &&
        entry.phase !== 'finalized' &&
        !(entry.executionId && ownExecutionIds.has(entry.executionId))
    )
    .map((entry) => entry.cwd)
}

function within(target: string, dir: string): boolean {
  const relative = path.relative(path.resolve(dir), path.resolve(target))
  return !relative.startsWith('..') && !path.isAbsolute(relative)
}

export type MergedBranchCleanup = {
  removed: string[]
  kept: { path: string; reason: string }[]
  detail: string
}

/**
 * Removes every clean linked worktree on a merged pull request's head branch,
 * then deletes the local branch when all its commits were merged. Never
 * forces a worktree removal and never touches the main checkout.
 */
export async function removeMergedBranchWorktrees(options: {
  repoRoot: string
  headBranch: string
  headOid: string | null
  baseBranch: string
  dryRun: boolean
  homeDir?: string
  /** This session and its ancestors; their own worktree is not "in use". */
  ownExecutionIds?: ReadonlySet<string>
  /** Worktrees another rule decided to keep, such as one another Run shares. */
  protectedPaths?: ReadonlySet<string>
  removeWorktree: (worktree: {
    path: string
    repo: string
  }) => Promise<boolean> | boolean
  git?: Git
}): Promise<MergedBranchCleanup> {
  const { headBranch, baseBranch, dryRun } = options
  const git = options.git ?? runGit
  const outcome: MergedBranchCleanup = { removed: [], kept: [], detail: '' }
  if (
    headBranch === baseBranch ||
    headBranch === 'main' ||
    headBranch === 'master'
  ) {
    outcome.detail = `Merged branch ${headBranch}: not a feature branch; left alone.`
    return outcome
  }
  // Resolved first: the current directory may be one of the removed worktrees.
  const repo = (await mainCheckout(git, options.repoRoot)) ?? options.repoRoot
  const listed = await git(repo, ['worktree', 'list', '--porcelain'])
  if (listed.code !== 0) {
    outcome.detail = `Merged branch ${headBranch}: could not list worktrees.`
    return outcome
  }
  const holders = parseWorktreeList(listed.stdout).filter(
    (record) => record.branch === headBranch
  )
  const busy = options.homeDir
    ? await runningWorkerCwds(
        options.homeDir,
        options.ownExecutionIds ?? new Set()
      )
    : []

  for (const record of holders) {
    const keep = (reason: string) =>
      outcome.kept.push({ path: record.path, reason })
    if (record.main) keep('main checkout')
    else if (record.locked) keep('locked')
    else if (record.prunable || !fs.existsSync(record.path)) keep('missing')
    else if (options.protectedPaths?.has(record.path))
      keep('shared with another Run')
    else if (busy.some((cwd) => within(cwd, record.path)))
      keep('in use by a running worker')
    else {
      const status = await git(record.path, [
        'status',
        '--porcelain',
        '--untracked-files=normal',
      ])
      if (status.code !== 0) keep('status unknown')
      else if (status.stdout.trim()) keep('dirty')
      else if (
        dryRun ||
        (await options.removeWorktree({ path: record.path, repo }))
      )
        outcome.removed.push(record.path)
      else keep('git refused removal')
    }
  }

  let branchNote = ''
  const tip = await git(repo, [
    'rev-parse',
    '--verify',
    '--quiet',
    `refs/heads/${headBranch}`,
  ])
  if (tip.code === 0 && tip.stdout.trim()) {
    const sha = tip.stdout.trim()
    const contains = async (revision: string) =>
      (await git(repo, ['merge-base', '--is-ancestor', sha, revision])).code ===
      0
    // A squash merge leaves the branch off the base, so the merged pull
    // request's head also proves its commits were merged.
    const merged =
      (options.headOid !== null &&
        (sha === options.headOid || (await contains(options.headOid)))) ||
      (await contains(`origin/${baseBranch}`))
    if (!merged)
      branchNote = ' Kept the local branch: it has commits outside the merge.'
    else if (outcome.kept.length > 0)
      branchNote = ' Kept the local branch: a worktree still holds it.'
    else if (dryRun) branchNote = ' Would delete the local branch.'
    else {
      const deleted = await git(repo, ['branch', '-D', headBranch])
      branchNote =
        deleted.code === 0
          ? ' Deleted the local branch.'
          : ' Kept the local branch: git refused to delete it.'
    }
  }

  const removed =
    outcome.removed.length > 0
      ? `${dryRun ? 'would remove' : 'removed'} ${outcome.removed.join(', ')}`
      : 'no worktree to remove'
  const kept = outcome.kept
    .map((item) => `; kept ${item.path} (${item.reason})`)
    .join('')
  outcome.detail = `Merged branch ${headBranch}: ${removed}${kept}.${branchNote}`
  return outcome
}
