import fs from 'node:fs'
import { lstat, readdir, realpath, rm, unlink } from 'node:fs/promises'
import path from 'node:path'

import {
  isProjectsApiUnavailable,
  type CleanupReceipt,
  type CleanupReceiptStep,
  type Result,
  type RunFinalizeInput,
  type RunFinalizeResult,
} from '@876/projects'
import {
  createDaemonClient,
  daemonPaths,
  type DaemonClient,
} from '@876/projects/agent-daemon'

import { resolveCallingExecutionId } from './daemon/commands.js'
import type { HostEnvironment } from './env.js'
import {
  classifyWorktree,
  integrationBases,
  liveCwds,
  mainCheckout,
  OwnedWorktrees,
  parseWorktreeList,
  runGit,
  worktreeFacts,
  type Git,
  type WorktreeClass,
  type WorktreeOrigin,
} from './daemon/cleanup.js'
import { resolveDelegationApi } from './daemon/delegations.js'
import { Journal } from './daemon/journal.js'
import { readProcfs } from './daemon/observer.js'
import { readFolder } from './plans.js'
import {
  defaultRunGh,
  readPullRequestMerge,
  removeMergedBranchWorktrees,
  type GhRunner,
} from './run-finalize-merge.js'
import { RUN_TEMP_KINDS } from './run-temp.js'
import { retryDocsDrafts, type DocsDraftsWrite } from './run-docs-drafts.js'

export type RunFinalizePlanFolder = {
  folder: string
  relativePath: string
  absolutePath: string
  files: { path: string; content: string }[]
  lastImportedAt?: number
}

export type RunFinalizeWorktreeInfo = {
  path: string
  repo: string
  runId: string
  classification: WorktreeClass
  origin: WorktreeOrigin
  reason?: string
  sharedWithOtherRun?: boolean
  exists?: boolean
}

export type RunFinalizeChildCancelResult = {
  status: 'stopped' | 'already-exited' | 'timed-out' | 'not-owned' | 'failed'
  detail?: string
}

export type RunFinalizeCommit = NonNullable<
  RunFinalizeInput['commits']
>[number]

export type RunFinalizeApi = {
  organizationId: string
  finalize(
    organizationId: string,
    runId: string,
    input: RunFinalizeInput
  ): Promise<Result<RunFinalizeResult>>
  upsertCleanupReceipt(
    organizationId: string,
    runId: string,
    input: {
      steps: CleanupReceiptStep[]
      remaining?: string[]
      recovery?: string | null
    }
  ): Promise<Result<CleanupReceipt>>
  getRun?(
    organizationId: string,
    runId: string
  ): Promise<
    Result<{
      id: string
      baseBranch?: string | null
      workingBranch?: string | null
      baseRevision?: string | null
    }>
  >
  getExecution(
    organizationId: string,
    executionId: string
  ): Promise<
    Result<{
      id: string
      runId: string
      parentExecutionId?: string | null
      status: string
    }>
  >
  /** D10: delivers docs drafts saved locally while the docs service was down. */
  writeDocsUnits?: DocsDraftsWrite
}

export type RunFinalizeCommandDeps = {
  api: RunFinalizeApi | null
  cwd?: string
  homeDir?: string
  tmpRoot?: string
  selfExecutionId?: string | null
  createDaemonClient?: (socketPath: string) => DaemonClient
  print: (line: string) => void
  resolvePlanFolder?: (
    runId: string,
    explicitFolder?: string
  ) =>
    | Promise<{
        folder: RunFinalizePlanFolder | null
        missingFolder?: string
        error?: string
      }>
    | {
        folder: RunFinalizePlanFolder | null
        missingFolder?: string
        error?: string
      }
  collectBranchCommits?: (
    runId: string,
    runMeta?: {
      baseBranch?: string | null
      workingBranch?: string | null
      baseRevision?: string | null
    } | null
  ) => Promise<RunFinalizeCommit[]> | RunFinalizeCommit[]
  collectPrCommit?: (
    prUrl: string
  ) => Promise<RunFinalizeCommit[]> | RunFinalizeCommit[]
  cancelAndWaitChild?: (
    runId: string,
    executionId: string
  ) => Promise<RunFinalizeChildCancelResult> | RunFinalizeChildCancelResult
  listRunWorktrees?: (
    runId: string,
    executionIds: string[]
  ) => Promise<RunFinalizeWorktreeInfo[]> | RunFinalizeWorktreeInfo[]
  removeWorktree?: (
    worktree: Pick<RunFinalizeWorktreeInfo, 'path' | 'repo'>
  ) => Promise<boolean> | boolean
  listRunTempPaths?: (
    runId: string,
    executionIds: string[]
  ) => Promise<string[]> | string[]
  removeTempPath?: (targetPath: string) => Promise<void> | void
  runGh?: GhRunner
  /** The session running this command, resolved the way every command does. */
  resolveCallingExecutionId?: () => Promise<string | null>
  removePlanFolder?: (
    relativePath: string,
    runId: string
  ) =>
    | Promise<{ status: 'deleted' | 'already-removed' | 'refused'; detail?: string }>
    | { status: 'deleted' | 'already-removed' | 'refused'; detail?: string }
}

export type ParsedRunFinalizeArgs = {
  /** Absent only with `--pr`: the calling session's Run is used. */
  runId?: string
  prUrl?: string
  planFolder?: string
  completeBriefs?: string[]
  removePlanFolder: boolean
  dryRun: boolean
}

export const RUN_FINALIZE_USAGE =
  "Usage: eight76 run finalize [--run <id>] [--pr <url>] [--plan <folder>] [--complete-briefs <key,key>] [--remove-plan-folder] [--dry-run] (pass --run, --pr or both; without --run the calling session's Run is used). Waits up to 5 minutes for the server; rerunning is safe"

const STEP_ORDER = [
  'plan-import',
  'decisions',
  'links',
  'docs-check',
  'issues',
  'goals',
  'briefs',
  'sessions',
  'children',
  'worktrees',
  'temp',
  'plan-folder',
  'receipt',
] as const

const DEFAULT_CHILD_EXIT_TIMEOUT_MS = 15_000
const CHILD_POLL_MS = 200
const TERMINAL_EXECUTION_STATUSES = new Set([
  'completed',
  'failed',
  'canceled',
  'quota-exhausted',
  'killed',
  'interrupted',
])

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function containsExactIdToken(text: string, id: string): boolean {
  if (!id || id.length < 4) return false
  const pattern = new RegExp(
    `(?:^|[^A-Za-z0-9_])${escapeRegExp(id)}(?:$|[^A-Za-z0-9_])`
  )
  return pattern.test(text)
}

function inside(targetPath: string, dir: string): boolean {
  const normTarget = path.resolve(targetPath)
  const normDir = path.resolve(dir)
  return normTarget === normDir || normTarget.startsWith(`${normDir}${path.sep}`)
}

export function buildRunFinalizeRecovery(
  runId: string,
  steps: readonly CleanupReceiptStep[],
  remaining: readonly string[]
): string | null {
  const failedSteps = steps
    .filter((s) => s.status === 'failed')
    .map((s) => s.name)
  const parts: string[] = []
  if (failedSteps.length > 0) {
    parts.push(`Resolve failed step(s): ${failedSteps.join(', ')}.`)
  }
  if (remaining.length > 0) {
    parts.push(`Inspect remaining resource(s): ${remaining.join(', ')}.`)
  }
  if (parts.length > 0) {
    parts.push(`Re-run eight76 run finalize --run ${runId}.`)
  }
  return parts.length > 0 ? parts.join(' ') : null
}

/**
 * Verifies a temp path is a direct child of `tmpRoot` (default `/tmp`), has no
 * traversal segments, and matches the exact `eight76-<kind>-<id>-<random>`
 * naming created by `runScopedTempPrefix` for `runId` or one of `executionIds`.
 */
export function isOwnedRunTempPath(
  candidatePath: string,
  runId: string,
  executionIds: readonly string[],
  tmpRoot = '/tmp'
): boolean {
  if (!candidatePath || !path.isAbsolute(candidatePath)) return false
  const rawSegments = candidatePath.split(/[\\/]/)
  if (rawSegments.includes('..')) return false

  const normalizedRoot = path.resolve(tmpRoot)
  const resolved = path.resolve(candidatePath)
  const rel = path.relative(normalizedRoot, resolved)
  if (
    !rel ||
    rel.startsWith('..') ||
    path.isAbsolute(rel) ||
    rel.includes(path.sep) ||
    rel.includes('/')
  ) {
    return false
  }

  const validIds = [runId, ...executionIds]
    .map((id) => (typeof id === 'string' ? id.trim() : ''))
    .filter((id) => id.length >= 4)
  if (validIds.length === 0) return false

  for (const kind of RUN_TEMP_KINDS) {
    const prefix = `eight76-${kind}-`
    if (!rel.startsWith(prefix)) continue
    const afterKind = rel.slice(prefix.length)
    for (const id of validIds) {
      if (afterKind.startsWith(`${id}-`) && afterKind.length > id.length + 1) {
        return true
      }
    }
  }

  return false
}

export type SafeTempEntryResult =
  | { safe: true; action: 'rm'; realPath: string }
  | { safe: true; action: 'unlink-symlink'; realPath: string }
  | { safe: false; action: 'unlink-symlink'; reason: string }
  | { safe: false; action: 'missing'; reason: string }
  | { safe: false; action: 'reject'; reason: string }

/**
 * Verifies filesystem ownership, type, and canonical containment of a temp
 * candidate inside `tmpRoot`.
 * - Rejects entries not owned by `process.getuid()`.
 * - Symlinks whose resolved target is outside `realpath(tmpRoot)` are never
 *   recursively removed; callers must only `unlink` the link itself.
 * - Non-symlinks must be regular files or directories whose canonical parent
 *   equals `realpath(tmpRoot)`.
 */
export async function safeTempEntry(
  candidatePath: string,
  tmpRoot = '/tmp',
  options: {
    lstatFn?: typeof lstat
    realpathFn?: typeof realpath
    getuid?: () => number
  } = {}
): Promise<SafeTempEntryResult> {
  const lstatFn = options.lstatFn ?? lstat
  const realpathFn = options.realpathFn ?? realpath
  const getuid =
    options.getuid ??
    (typeof process.getuid === 'function' ? () => process.getuid!() : null)

  let stat: Awaited<ReturnType<typeof lstat>>
  try {
    stat = await lstatFn(candidatePath)
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
      return { safe: false, action: 'missing', reason: 'entry does not exist' }
    }
    return {
      safe: false,
      action: 'reject',
      reason: `cannot lstat temp entry: ${err instanceof Error ? err.message : String(err)}`,
    }
  }

  if (getuid !== null && stat.uid !== getuid()) {
    return {
      safe: false,
      action: 'reject',
      reason: `temp entry uid ${stat.uid} does not match current user uid ${getuid()}`,
    }
  }

  let realTmpRoot: string
  try {
    realTmpRoot = await realpathFn(tmpRoot)
  } catch (err) {
    return {
      safe: false,
      action: 'reject',
      reason: `cannot resolve tmpRoot: ${err instanceof Error ? err.message : String(err)}`,
    }
  }

  if (stat.isSymbolicLink()) {
    let realParent: string
    try {
      realParent = await realpathFn(path.dirname(candidatePath))
    } catch {
      return {
        safe: false,
        action: 'reject',
        reason: 'cannot resolve symlink parent directory',
      }
    }
    if (realParent !== realTmpRoot) {
      return {
        safe: false,
        action: 'reject',
        reason: 'symlink parent directory is outside tmpRoot',
      }
    }

    let target: string | null = null
    try {
      target = await realpathFn(candidatePath)
    } catch {
      target = null
    }
    if (!target || !inside(target, realTmpRoot)) {
      return {
        safe: false,
        action: 'unlink-symlink',
        reason: 'symlink target resolves outside tmpRoot',
      }
    }
    return { safe: true, action: 'unlink-symlink', realPath: target }
  }

  if (!stat.isFile() && !stat.isDirectory()) {
    return {
      safe: false,
      action: 'reject',
      reason: 'temp entry is neither a regular file nor a directory',
    }
  }

  let realCandidate: string
  try {
    realCandidate = await realpathFn(candidatePath)
  } catch (err) {
    return {
      safe: false,
      action: 'reject',
      reason: `cannot resolve temp entry: ${err instanceof Error ? err.message : String(err)}`,
    }
  }

  if (path.dirname(realCandidate) !== realTmpRoot) {
    return {
      safe: false,
      action: 'reject',
      reason: 'temp entry parent resolves outside tmpRoot',
    }
  }

  return { safe: true, action: 'rm', realPath: realCandidate }
}

/**
 * Validates that a plan folder path resolves strictly to a single `<slug>`
 * directory directly under `<repoRoot>/plans/` without traversal or symlink escape.
 */
export function validatePlanFolderPath(
  repoRoot: string,
  folderArg: string
):
  | {
      ok: true
      folderName: string
      relativePath: string
      absolutePath: string
    }
  | { ok: false; reason: string } {
  const trimmed = folderArg.trim().replace(/[\\/]+$/, '')
  if (!trimmed) {
    return { ok: false, reason: 'Plan folder path is empty.' }
  }
  if (trimmed.split(/[\\/]/).includes('..')) {
    return {
      ok: false,
      reason: `Refusing plan folder outside plans/<slug>: ${folderArg}`,
    }
  }

  const plansRoot = path.resolve(repoRoot, 'plans')
  let candidate: string
  if (trimmed === 'plans' || trimmed === '.') {
    return {
      ok: false,
      reason: `Refusing plan folder outside plans/<slug>: ${folderArg}`,
    }
  }
  if (path.isAbsolute(trimmed)) {
    candidate = path.resolve(trimmed)
  } else if (trimmed.startsWith(`plans${path.sep}`) || trimmed.startsWith('plans/')) {
    candidate = path.resolve(repoRoot, trimmed)
  } else if (
    !trimmed.includes('/') &&
    !trimmed.includes('\\') &&
    fs.existsSync(path.resolve(plansRoot, trimmed))
  ) {
    candidate = path.resolve(plansRoot, trimmed)
  } else {
    return {
      ok: false,
      reason: `Refusing plan folder outside plans/<slug>: ${folderArg}`,
    }
  }

  const relFromPlans = path.relative(plansRoot, candidate)
  if (
    !relFromPlans ||
    relFromPlans === '.' ||
    relFromPlans.startsWith('..') ||
    path.isAbsolute(relFromPlans) ||
    relFromPlans.includes(path.sep) ||
    relFromPlans.includes('/')
  ) {
    return {
      ok: false,
      reason: `Refusing plan folder outside plans/<slug>: ${folderArg}`,
    }
  }

  if (fs.existsSync(plansRoot) && fs.existsSync(candidate)) {
    const realPlansRoot = fs.realpathSync(plansRoot)
    const realCandidate = fs.realpathSync(candidate)
    const realRel = path.relative(realPlansRoot, realCandidate)
    if (
      !realRel ||
      realRel.startsWith('..') ||
      path.isAbsolute(realRel) ||
      realRel.includes(path.sep)
    ) {
      return {
        ok: false,
        reason: `Refusing symlinked plan folder outside plans/<slug>: ${folderArg}`,
      }
    }
  }

  return {
    ok: true,
    folderName: relFromPlans,
    relativePath: `plans/${relFromPlans}`,
    absolutePath: candidate,
  }
}

export function inspectPlanFolderOwnership(
  folderPath: string,
  runId: string
): {
  matches: boolean
  conflictRunId: string | null
} {
  let manifestRunId: string | null = null
  const manifestPath = path.join(folderPath, 'manifest.json')
  if (fs.existsSync(manifestPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
        runId?: unknown
      }
      if (typeof parsed.runId === 'string' && parsed.runId.trim()) {
        manifestRunId = parsed.runId.trim()
      }
    } catch {
      // ignore unparseable manifest
    }
  }

  if (manifestRunId) {
    if (manifestRunId === runId) {
      return { matches: true, conflictRunId: null }
    }
    return { matches: false, conflictRunId: manifestRunId }
  }

  const planMdPath = path.join(folderPath, 'plan.md')
  if (fs.existsSync(planMdPath)) {
    const content = fs.readFileSync(planMdPath, 'utf8')
    if (containsExactIdToken(content, runId)) {
      return { matches: true, conflictRunId: null }
    }
    const namedRunIds = [
      ...new Set(content.match(/\bimprun_[A-Za-z0-9_-]+\b/g) ?? []),
    ]
    if (namedRunIds.length > 0 && !namedRunIds.includes(runId)) {
      return { matches: false, conflictRunId: namedRunIds[0]! }
    }
  }

  return { matches: false, conflictRunId: null }
}

function loadPlanFolderFiles(
  absolutePath: string,
  folderName: string,
  relativePath: string
): RunFinalizePlanFolder {
  const allFiles = readFolder(absolutePath, absolutePath)
  let lastImportedAt: number | undefined
  const manifestFile = allFiles.find((f) => f.path === 'manifest.json')
  if (manifestFile) {
    try {
      const parsed = JSON.parse(manifestFile.content) as {
        importedAt?: unknown
      }
      if (typeof parsed.importedAt === 'number') {
        lastImportedAt = parsed.importedAt
      }
    } catch {
      // ignore unparseable manifest
    }
  }
  const files = allFiles.filter((f) => f.path !== 'manifest.json')
  return {
    folder: folderName,
    relativePath,
    absolutePath,
    files,
    ...(lastImportedAt !== undefined ? { lastImportedAt } : {}),
  }
}

export function resolveRunPlanFolderFromDisk(
  repoRoot: string,
  runId: string,
  explicitFolder?: string
): {
  folder: RunFinalizePlanFolder | null
  missingFolder?: string
  error?: string
} {
  if (explicitFolder) {
    const validated = validatePlanFolderPath(repoRoot, explicitFolder)
    if (!validated.ok) return { folder: null, error: validated.reason }
    if (!fs.existsSync(validated.absolutePath)) {
      return { folder: null, missingFolder: validated.relativePath }
    }
    if (!fs.statSync(validated.absolutePath).isDirectory()) {
      return {
        folder: null,
        error: `Plan path is not a directory: ${validated.relativePath}`,
      }
    }
    const ownership = inspectPlanFolderOwnership(validated.absolutePath, runId)
    if (ownership.conflictRunId) {
      return {
        folder: null,
        error: `Plan folder ${validated.relativePath} belongs to run ${ownership.conflictRunId}, not ${runId}.`,
      }
    }
    return {
      folder: loadPlanFolderFiles(
        validated.absolutePath,
        validated.folderName,
        validated.relativePath
      ),
    }
  }

  const plansRoot = path.resolve(repoRoot, 'plans')
  if (!fs.existsSync(plansRoot)) return { folder: null }
  const entries = fs
    .readdirSync(plansRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .sort((a, b) => a.name.localeCompare(b.name))

  const matched: {
    folderName: string
    relativePath: string
    absolutePath: string
  }[] = []
  for (const entry of entries) {
    const validated = validatePlanFolderPath(repoRoot, `plans/${entry.name}`)
    if (!validated.ok) continue
    const ownership = inspectPlanFolderOwnership(validated.absolutePath, runId)
    if (ownership.matches) {
      matched.push(validated)
    }
  }

  if (matched.length === 0) return { folder: null }
  if (matched.length > 1) {
    return {
      folder: null,
      error: `Multiple plan folders name run ${runId}: ${matched.map((m) => m.relativePath).join(', ')}. Pass --plan <folder>.`,
    }
  }

  const chosen = matched[0]!
  return {
    folder: loadPlanFolderFiles(
      chosen.absolutePath,
      chosen.folderName,
      chosen.relativePath
    ),
  }
}

export type ParsedGitHubPrUrl = {
  owner: string
  repo: string
  fullName: string
  number: number
  remoteUrl: string
  canonicalUrl: string
}

export function parseGitHubPrUrl(url: string): ParsedGitHubPrUrl | null {
  const trimmed = url.trim()
  if (!trimmed) return null
  const ghMatch =
    /^https?:\/\/github\.com\/([a-zA-Z0-9._-]+)\/([a-zA-Z0-9._-]+)\/pulls?\/(\d+)(?:[/?#].*)?$/i.exec(
      trimmed
    )
  if (ghMatch?.[1] && ghMatch[2] && ghMatch[3]) {
    const owner = ghMatch[1]
    const repo = ghMatch[2]
    const number = Number(ghMatch[3])
    return {
      owner,
      repo,
      fullName: `${owner}/${repo}`,
      number,
      remoteUrl: `https://github.com/${owner}/${repo}`,
      canonicalUrl: `https://github.com/${owner}/${repo}/pull/${number}`,
    }
  }
  const shortMatch =
    /^([a-zA-Z0-9._-]+)\/([a-zA-Z0-9._-]+)(?:\s+)?#(\d+)$/.exec(trimmed)
  if (shortMatch?.[1] && shortMatch[2] && shortMatch[3]) {
    const owner = shortMatch[1]
    const repo = shortMatch[2]
    const number = Number(shortMatch[3])
    return {
      owner,
      repo,
      fullName: `${owner}/${repo}`,
      number,
      remoteUrl: `https://github.com/${owner}/${repo}`,
      canonicalUrl: `https://github.com/${owner}/${repo}/pull/${number}`,
    }
  }
  return null
}

export function extractGitHubRepoSlug(remoteUrl: string): string | null {
  const trimmed = remoteUrl
    .trim()
    .replace(/\.git$/i, '')
    .replace(/\/+$/, '')
  if (!trimmed) return null
  const ssh = /^[\w.-]+@github\.com:([a-zA-Z0-9._-]+)\/([a-zA-Z0-9._-]+)$/i.exec(
    trimmed
  )
  if (ssh?.[1] && ssh[2]) return `${ssh[1]}/${ssh[2]}`.toLowerCase()
  const https =
    /^(?:https?|ssh):\/\/(?:[^@/]+@)?github\.com\/([a-zA-Z0-9._-]+)\/([a-zA-Z0-9._-]+)$/i.exec(
      trimmed
    )
  if (https?.[1] && https[2]) return `${https[1]}/${https[2]}`.toLowerCase()
  const bare = /^([a-zA-Z0-9._-]+)\/([a-zA-Z0-9._-]+)$/.exec(trimmed)
  if (bare?.[1] && bare[2]) return `${bare[1]}/${bare[2]}`.toLowerCase()
  return null
}

function parseGitShowCommit(
  stdout: string,
  remoteUrl?: string
): RunFinalizeCommit | null {
  const lines = stdout.split(/\r?\n/)
  const fullSha = lines[0]?.trim()
  if (!fullSha || !/^[0-9a-fA-F]{7,64}$/.test(fullSha)) return null
  const rawParent = lines[1]?.trim() ?? ''
  const parentSha =
    rawParent.length > 0 ? (rawParent.split(/\s+/)[0] ?? null) : null
  const committedAt =
    Number.parseInt(lines[2]?.trim() ?? '', 10) || Math.floor(Date.now() / 1000)

  const paths: RunFinalizeCommit['paths'] = []
  for (let i = 3; i < lines.length; i++) {
    const line = lines[i]?.trim()
    if (!line) continue
    const tabIndex = line.indexOf('\t')
    if (tabIndex === -1) continue
    const code = line.slice(0, tabIndex).trim()
    const rest = line.slice(tabIndex + 1).trim()
    const parts = rest.split('\t')
    let status: 'added' | 'modified' | 'deleted' | 'renamed' = 'modified'
    let filePath = rest
    let oldPath: string | null | undefined
    if (code.startsWith('A')) status = 'added'
    else if (code.startsWith('D')) status = 'deleted'
    else if (code.startsWith('R')) {
      status = 'renamed'
      if (parts.length >= 2) {
        oldPath = parts[0]!.replace(/^"|"$/g, '').trim()
        filePath = parts[1]!.replace(/^"|"$/g, '').trim()
      }
    }
    filePath = filePath.replace(/^"|"$/g, '')
    paths.push({
      path: filePath,
      ...(oldPath !== undefined ? { oldPath } : {}),
      status,
    })
  }

  return {
    sha: fullSha,
    parentSha,
    committedAt,
    ...(remoteUrl ? { remoteUrl } : {}),
    paths,
  }
}

async function collectSquashOrMergeCommitForPr(
  cwd: string,
  prInfo: ParsedGitHubPrUrl,
  baseCandidates: readonly string[],
  remoteUrl: string | undefined,
  git: Git
): Promise<RunFinalizeCommit[]> {
  const refsToSearch = [...new Set(['HEAD', ...baseCandidates])]
  const prSubjectPattern = new RegExp(
    `\\(#${prInfo.number}\\)\\s*$|^Merge pull request #${prInfo.number}\\b`
  )
  for (const ref of refsToSearch) {
    const logRes = await git(cwd, [
      'log',
      '--first-parent',
      '-n',
      '100',
      '--format=%H\t%s',
      ref,
    ])
    if (logRes.code !== 0 || !logRes.stdout) continue
    for (const line of logRes.stdout.split(/\r?\n/)) {
      const tabIdx = line.indexOf('\t')
      if (tabIdx === -1) continue
      const sha = line.slice(0, tabIdx).trim()
      const subject = line.slice(tabIdx + 1).trim()
      if (!sha || !prSubjectPattern.test(subject)) continue
      const showRes = await git(cwd, [
        'show',
        '-m',
        '--first-parent',
        '--name-status',
        '--format=%H%n%P%n%ct',
        '--no-renames',
        sha,
      ])
      if (showRes.code !== 0 || !showRes.stdout) continue
      const parsedCommit = parseGitShowCommit(
        showRes.stdout,
        remoteUrl ?? prInfo.remoteUrl
      )
      if (parsedCommit) return [parsedCommit]
    }
  }
  return []
}

export async function collectBranchCommitsFromGit(
  cwd: string,
  runMeta: {
    baseBranch?: string | null
    workingBranch?: string | null
    baseRevision?: string | null
  } | null,
  git: Git = runGit,
  options: { prUrl?: string | null } = {}
): Promise<RunFinalizeCommit[]> {
  const remoteUrlRes = await git(cwd, ['remote', 'get-url', 'origin'])
  const remoteUrl =
    remoteUrlRes.code === 0 && remoteUrlRes.stdout
      ? remoteUrlRes.stdout.trim()
      : undefined

  const prInfo = options.prUrl ? parseGitHubPrUrl(options.prUrl) : null
  if (prInfo && remoteUrl) {
    const localSlug = extractGitHubRepoSlug(remoteUrl)
    if (localSlug && localSlug !== prInfo.fullName.toLowerCase()) {
      return []
    }
  }

  const baseCandidates: string[] = []
  if (runMeta?.baseRevision) baseCandidates.push(runMeta.baseRevision)
  if (runMeta?.baseBranch) {
    baseCandidates.push(`origin/${runMeta.baseBranch}`, runMeta.baseBranch)
  }
  const remoteHead = await git(cwd, [
    'symbolic-ref',
    '--quiet',
    '--short',
    'refs/remotes/origin/HEAD',
  ])
  if (remoteHead.code === 0 && remoteHead.stdout) {
    baseCandidates.push(remoteHead.stdout)
  }
  baseCandidates.push('origin/main', 'main', 'origin/master', 'master')

  const branchRes = await git(cwd, ['rev-parse', '--abbrev-ref', 'HEAD'])
  const currentBranch =
    branchRes.code === 0 && branchRes.stdout ? branchRes.stdout.trim() : null

  const onFeatureBranch =
    currentBranch !== null &&
    (runMeta?.workingBranch
      ? currentBranch === runMeta.workingBranch
      : currentBranch !== 'main' &&
        currentBranch !== 'master' &&
        currentBranch !== 'HEAD')

  if (onFeatureBranch) {
    let mergeBase: string | null = null
    for (const candidate of baseCandidates) {
      const res = await git(cwd, ['merge-base', candidate, 'HEAD'])
      if (res.code === 0 && res.stdout) {
        mergeBase = res.stdout.trim()
        break
      }
    }
    if (mergeBase) {
      const revList = await git(cwd, [
        'rev-list',
        '--no-merges',
        '--reverse',
        '--max-count=200',
        `${mergeBase}..HEAD`,
      ])
      if (revList.code === 0 && revList.stdout) {
        const shas = revList.stdout
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean)
        const commits: RunFinalizeCommit[] = []
        for (const sha of shas) {
          const showRes = await git(cwd, [
            'show',
            '--name-status',
            '--format=%H%n%P%n%ct',
            '--no-renames',
            sha,
          ])
          if (showRes.code !== 0 || !showRes.stdout) continue
          const commit = parseGitShowCommit(showRes.stdout, remoteUrl)
          if (commit) commits.push(commit)
        }
        if (commits.length > 0) return commits
      }
    }
  }

  if (prInfo) {
    return collectSquashOrMergeCommitForPr(
      cwd,
      prInfo,
      baseCandidates,
      remoteUrl,
      git
    )
  }

  return []
}

export async function collectPrCommitFromGitHub(
  prUrl: string,
  runGh: GhRunner = defaultRunGh
): Promise<RunFinalizeCommit[]> {
  const prInfo = parseGitHubPrUrl(prUrl)
  if (!prInfo) return []
  const res = await runGh([
    'pr',
    'view',
    String(prInfo.number),
    '--repo',
    prInfo.fullName,
    '--json',
    'state,mergeCommit,mergedAt,files',
  ])
  if (res.code !== 0 || !res.stdout) return []
  let parsed: {
    state?: unknown
    mergeCommit?: { oid?: unknown } | null
    mergedAt?: unknown
    files?: Array<{ path?: unknown; changeType?: unknown }> | null
  }
  try {
    parsed = JSON.parse(res.stdout) as typeof parsed
  } catch {
    return []
  }
  if (
    typeof parsed.state !== 'string' ||
    parsed.state.toUpperCase() !== 'MERGED'
  ) {
    return []
  }
  const sha =
    typeof parsed.mergeCommit?.oid === 'string'
      ? parsed.mergeCommit.oid.trim()
      : ''
  if (!/^[0-9a-fA-F]{7,64}$/.test(sha)) return []

  const mergedMs =
    typeof parsed.mergedAt === 'string' ? Date.parse(parsed.mergedAt) : Number.NaN
  const committedAt = Number.isFinite(mergedMs)
    ? Math.floor(mergedMs / 1000)
    : Math.floor(Date.now() / 1000)

  const paths: RunFinalizeCommit['paths'] = []
  for (const file of parsed.files ?? []) {
    if (typeof file?.path !== 'string' || !file.path.trim()) continue
    const rawType =
      typeof file.changeType === 'string' ? file.changeType.toUpperCase() : ''
    const status: 'added' | 'modified' | 'deleted' | 'renamed' =
      rawType === 'ADDED' || rawType === 'COPIED'
        ? 'added'
        : rawType === 'DELETED' || rawType === 'REMOVED'
          ? 'deleted'
          : rawType === 'RENAMED'
            ? 'renamed'
            : 'modified'
    paths.push({ path: file.path.trim(), status })
  }

  return [
    {
      sha,
      parentSha: null,
      committedAt,
      remoteUrl: prInfo.remoteUrl,
      paths,
    },
  ]
}

/**
 * Discovers linked git worktrees registered to THIS exact Run via the local
 * daemon journal/state, delegating safety classification to `worktreeFacts`
 * and `classifyWorktree` from `cli/src/daemon/cleanup.ts`.
 * Never returns the main checkout as removable.
 */
export async function listRunWorktreesFromHost(
  homeDir: string,
  runId: string,
  executionIds: readonly string[],
  options: {
    git?: Git
    readProc?: typeof readProcfs
  } = {}
): Promise<RunFinalizeWorktreeInfo[]> {
  const git = options.git ?? runGit
  const paths = daemonPaths(homeDir, process.env)
  const state = await new Journal(paths).load().catch(() => ({
    eventSeq: 0,
    entries: {},
  }))
  const entries = Object.values(state.entries)
  const execSet = new Set(executionIds)

  const runEntries = entries.filter(
    (entry) =>
      entry.launch?.runId === runId ||
      (entry.executionId !== null && execSet.has(entry.executionId))
  )
  if (runEntries.length === 0) return []

  const otherEntries = entries.filter((entry) => !runEntries.includes(entry))

  const ownedStore = new OwnedWorktrees(
    path.join(paths.dir, 'owned-worktrees.json')
  )
  const ownedRecords = await ownedStore.load().catch(() => [])
  const ownedPaths = new Set(ownedRecords.map((entry) => entry.path))

  const table = await (options.readProc ?? readProcfs)().catch(
    () => new Map()
  )
  const activeCwds = await liveCwds(table).catch(() => [] as string[])
  const runningEntryCwds = entries
    .filter((entry) => entry.exit === null && entry.phase !== 'finalized')
    .map((entry) => entry.cwd)
  const allLiveCwds = [...activeCwds, ...runningEntryCwds]
  const t3Root = path.join(homeDir, '.t3', 'worktrees')

  const seenPaths = new Set<string>()
  const results: RunFinalizeWorktreeInfo[] = []
  const worktreeListCache = new Map<
    string,
    ReturnType<typeof parseWorktreeList>
  >()
  const basesCache = new Map<string, string[]>()

  for (const entry of runEntries) {
    if (!entry.cwd || !fs.existsSync(entry.cwd)) continue
    const repo = await mainCheckout(git, entry.cwd)
    if (!repo) continue

    let records = worktreeListCache.get(repo)
    if (!records) {
      const listed = await git(repo, ['worktree', 'list', '--porcelain'])
      records = listed.code === 0 ? parseWorktreeList(listed.stdout) : []
      worktreeListCache.set(repo, records)
    }

    // Choose the longest matching path so nested worktrees (<repo>/.worktrees/x)
    // resolve to their own linked worktree record rather than the main checkout.
    const record = records
      .filter((r) => inside(entry.cwd, r.path))
      .sort((a, b) => b.path.length - a.path.length)[0]
    if (!record || record.main) continue
    if (seenPaths.has(record.path)) continue
    seenPaths.add(record.path)

    let bases = basesCache.get(repo)
    if (!bases) {
      bases = await integrationBases(git, repo)
      basesCache.set(repo, bases)
    }

    const ownedHere = [...ownedPaths].some((p) => inside(p, record.path))
    const facts = await worktreeFacts(git, repo, record, {
      bases,
      liveCwds: allLiveCwds,
      owned: ownedHere ? new Set([record.path]) : new Set(),
      t3Root,
    })
    const verdict = classifyWorktree(facts)
    const sharedWithOtherRun = otherEntries.some((other) =>
      inside(other.cwd, record.path)
    )

    results.push({
      path: record.path,
      repo,
      runId,
      classification: verdict.class,
      origin: facts.origin,
      reason: verdict.reason,
      sharedWithOtherRun,
      exists: !record.prunable && fs.existsSync(record.path),
    })
  }

  return results
}

export async function removeWorktreeSafely(
  worktree: Pick<RunFinalizeWorktreeInfo, 'path' | 'repo'>,
  git: Git = runGit
): Promise<boolean> {
  if (!fs.existsSync(worktree.path)) return true
  // Never pass --force: git itself refuses dirty worktrees as a second safety belt.
  const res = await git(worktree.repo, ['worktree', 'remove', worktree.path])
  return res.code === 0
}

export async function listRunTempPathsFromHost(
  runId: string,
  executionIds: readonly string[],
  tmpRoot = '/tmp'
): Promise<string[]> {
  if (!fs.existsSync(tmpRoot)) return []
  const names = await readdir(tmpRoot).catch(() => [] as string[])
  const found: string[] = []
  for (const name of names) {
    const candidate = path.join(tmpRoot, name)
    if (!isOwnedRunTempPath(candidate, runId, executionIds, tmpRoot)) {
      continue
    }
    const checked = await safeTempEntry(candidate, tmpRoot)
    if (checked.action === 'rm' || checked.action === 'unlink-symlink') {
      found.push(candidate)
    }
  }
  return found.sort()
}

export async function cancelAndWaitChildOnDaemon(
  homeDir: string,
  api: RunFinalizeApi,
  runId: string,
  executionId: string,
  timeoutMs = DEFAULT_CHILD_EXIT_TIMEOUT_MS,
  options: {
    createDaemonClient?: (socketPath: string) => DaemonClient
  } = {}
): Promise<RunFinalizeChildCancelResult> {
  const execRes = await api
    .getExecution(api.organizationId, executionId)
    .catch(() => null)
  if (!execRes?.data) {
    return {
      status: 'failed',
      detail: 'could not verify execution belongs to run',
    }
  }
  if (execRes.data.runId !== runId) {
    return {
      status: 'not-owned',
      detail: `Execution ${executionId} belongs to run ${execRes.data.runId}, not ${runId}.`,
    }
  }
  if (execRes.data.parentExecutionId == null) {
    return {
      status: 'not-owned',
      detail: `Execution ${executionId} is not a child execution (parentExecutionId is null).`,
    }
  }
  // Finalize ends sessions server-side before this step, so a closed record can
  // still have a live local process that needs stopping.
  const closed = TERMINAL_EXECUTION_STATUSES.has(execRes.data.status)

  const makeDaemon = options.createDaemonClient ?? createDaemonClient
  const daemon = makeDaemon(daemonPaths(homeDir, process.env).socket)
  let statusRes
  try {
    statusRes = await daemon.call('status', {}, 2000)
  } catch {
    if (closed) return { status: 'already-exited' }
    return {
      status: 'failed',
      detail: 'local agent daemon is not reachable',
    }
  }

  const proc = statusRes.processes.find((p) => p.executionId === executionId)
  if (closed && (!proc?.managed || proc.phase === 'finalized')) {
    return { status: 'already-exited' }
  }
  if (!proc) {
    return {
      status: 'not-owned',
      detail: "not running under this machine's daemon; stop where it runs",
    }
  }
  if (!proc.managed) {
    return {
      status: 'not-owned',
      detail: 'not launched by 876 daemon; stop where it runs',
    }
  }
  if (proc.phase === 'finalized') {
    return { status: 'already-exited' }
  }

  let cancelRes: { cancelled: boolean }
  try {
    cancelRes = await daemon.call('cancel', {
      executionId,
      reason: `Run finalize for ${runId}`,
    })
  } catch (err) {
    return {
      status: 'failed',
      detail: err instanceof Error ? err.message : String(err),
    }
  }

  if (!cancelRes.cancelled) {
    return {
      status: 'failed',
      detail: 'daemon did not cancel running child',
    }
  }

  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const remainingMs = Math.max(50, deadline - Date.now())
    const event = await daemon
      .call(
        'events.next',
        { executionId, timeoutMs: Math.min(remainingMs, 1000) },
        Math.min(remainingMs, 1000) + 1500
      )
      .then((res) => res.event)
      .catch(() => null)
    if (event) return { status: 'stopped' }

    const latest = await daemon.call('status', {}, 1500).catch(() => null)
    const latestProc = latest?.processes.find(
      (p) => p.executionId === executionId
    )
    if (!latestProc || latestProc.phase === 'finalized') {
      return { status: 'stopped' }
    }
    await new Promise((resolve) => setTimeout(resolve, CHILD_POLL_MS))
  }

  return {
    status: 'timed-out',
    detail: `child did not exit within ${timeoutMs}ms`,
  }
}

export function parseRunFinalizeArgs(
  args: string[]
): ParsedRunFinalizeArgs | { help: true } | { error: string } {
  if (args.includes('--help') || args.includes('-h')) {
    return { help: true }
  }

  let runId: string | undefined
  let prUrl: string | undefined
  let planFolder: string | undefined
  let completeBriefs: string[] | undefined
  let removePlanFolder = false
  let dryRun = false

  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!
    if (arg === '--run') {
      const val = args[++i]
      if (!val || val.startsWith('--')) return { error: RUN_FINALIZE_USAGE }
      runId = val
    } else if (arg === '--pr') {
      const val = args[++i]
      if (!val || val.startsWith('--')) return { error: RUN_FINALIZE_USAGE }
      prUrl = val
    } else if (arg === '--plan') {
      const val = args[++i]
      if (!val || val.startsWith('--')) return { error: RUN_FINALIZE_USAGE }
      planFolder = val
    } else if (arg === '--complete-briefs') {
      const val = args[++i]
      const keys = (val ?? '')
        .split(',')
        .map((key) => key.trim())
        .filter(Boolean)
      if (!val || val.startsWith('--') || !keys.length)
        return { error: RUN_FINALIZE_USAGE }
      completeBriefs = [...(completeBriefs ?? []), ...keys]
    } else if (arg === '--remove-plan-folder') {
      removePlanFolder = true
    } else if (arg === '--dry-run') {
      dryRun = true
    } else if (arg.startsWith('--')) {
      return { error: `Unknown option ${arg}. ${RUN_FINALIZE_USAGE}` }
    } else {
      return { error: `Unexpected argument ${arg}. ${RUN_FINALIZE_USAGE}` }
    }
  }

  if (!runId?.trim() && !prUrl?.trim()) {
    return { error: `Pass --run <id>, or --pr <url>. ${RUN_FINALIZE_USAGE}` }
  }

  return {
    ...(runId?.trim() ? { runId: runId.trim() } : {}),
    ...(prUrl ? { prUrl: prUrl.trim() } : {}),
    ...(planFolder ? { planFolder: planFolder.trim() } : {}),
    ...(completeBriefs ? { completeBriefs } : {}),
    removePlanFolder,
    dryRun,
  }
}

type SelfAncestryResult = {
  excluded: Set<string>
  incomplete: boolean
}

async function collectSelfAndAncestors(
  api: RunFinalizeApi,
  selfExecutionId: string
): Promise<SelfAncestryResult> {
  const excluded = new Set<string>([selfExecutionId])
  let currentId: string | null = selfExecutionId
  let reachedRoot = false
  for (let depth = 0; depth < 32 && currentId; depth++) {
    const res: Awaited<ReturnType<RunFinalizeApi['getExecution']>> | null =
      await api.getExecution(api.organizationId, currentId).catch(() => null)
    if (!res || res.error || !res.data) {
      return { excluded, incomplete: true }
    }
    const parentId: string | null = res.data.parentExecutionId ?? null
    if (!parentId) {
      reachedRoot = true
      break
    }
    if (excluded.has(parentId)) {
      return { excluded, incomplete: true }
    }
    excluded.add(parentId)
    currentId = parentId
  }
  return { excluded, incomplete: !reachedRoot }
}

/**
 * Whether the pull request belongs to the repository being cleaned. A remote
 * that names no GitHub repository counts only when the merge commit was found
 * in it.
 */
async function isPullRequestRepository(
  repoRoot: string,
  prUrl: string | undefined,
  mergeCommitFound: boolean
): Promise<boolean> {
  const remote = await runGit(repoRoot, ['remote', 'get-url', 'origin'])
  const local =
    remote.code === 0 ? extractGitHubRepoSlug(remote.stdout) : null
  const pr = prUrl ? parseGitHubPrUrl(prUrl) : null
  return local && pr
    ? local === pr.fullName.toLowerCase()
    : mergeCommitFound
}

/** Shown when the server's answer was lost, so its progress is unknown. */
function rerunAdvice(runId: string, args: string[]): string {
  const rerun = [
    'eight76 run finalize',
    ...(args.includes('--run') ? [] : ['--run', runId]),
    ...args,
  ].join(' ')
  return `The server may have stopped partway through Run ${runId}. Rerun: ${rerun}\nRerunning is safe: finalize resumes where it stopped. Do not close Issues, Runs or sessions by hand.`
}

export async function runFinalizeCommand(
  args: string[],
  deps: RunFinalizeCommandDeps
): Promise<number> {
  const parsed = parseRunFinalizeArgs(args)
  if ('help' in parsed) {
    deps.print(RUN_FINALIZE_USAGE)
    return 0
  }
  if ('error' in parsed) {
    deps.print(parsed.error)
    return 1
  }

  if (!deps.api) {
    deps.print('not logged in to 876 Projects')
    return 1
  }

  const cwd = deps.cwd ?? process.cwd()
  const topLevel = await runGit(cwd, ['rev-parse', '--show-toplevel']).catch(
    () => ({ code: 1, stdout: '' })
  )
  const repoRoot =
    topLevel.code === 0 && topLevel.stdout.trim()
      ? topLevel.stdout.trim()
      : cwd
  const tmpRoot = deps.tmpRoot ?? '/tmp'
  const selfExecutionId =
    (deps.selfExecutionId !== undefined
      ? deps.selfExecutionId
      : ((await deps.resolveCallingExecutionId?.().catch(() => null)) ??
        process.env.PROJECTS_EXECUTION_ID)
    )?.trim() || null

  let runId = parsed.runId
  if (!runId) {
    const session = selfExecutionId
      ? await deps.api
          .getExecution(deps.api.organizationId, selfExecutionId)
          .catch(() => null)
      : null
    runId = session?.data?.runId
    if (!runId) {
      deps.print(
        'No Run found for the calling session: pass --run <id>. ' +
          RUN_FINALIZE_USAGE
      )
      return 1
    }
    deps.print(`Using the calling session's Run ${runId}.`)
  }

  const resolvedPlan = deps.resolvePlanFolder
    ? await deps.resolvePlanFolder(runId, parsed.planFolder)
    : resolveRunPlanFolderFromDisk(repoRoot, runId, parsed.planFolder)

  if (resolvedPlan.error) {
    deps.print(`Error: ${resolvedPlan.error}`)
    return 1
  }

  const plan = resolvedPlan.folder
  let runMeta: {
    baseBranch?: string | null
    workingBranch?: string | null
    baseRevision?: string | null
  } | null = null
  if (deps.api.getRun) {
    const runRes = await deps.api
      .getRun(deps.api.organizationId, runId)
      .catch(() => null)
    if (runRes && !runRes.error) {
      runMeta = runRes.data
    }
  }

  const normalizedPrUrl = parsed.prUrl
    ? (parseGitHubPrUrl(parsed.prUrl)?.canonicalUrl ?? parsed.prUrl)
    : undefined

  const pullRequest = normalizedPrUrl
    ? await readPullRequestMerge({
        prUrl: normalizedPrUrl,
        repoRoot,
        dryRun: parsed.dryRun,
        print: deps.print,
        ...(deps.runGh ? { runGh: deps.runGh } : {}),
      })
    : null

  let commits = deps.collectBranchCommits
    ? await deps.collectBranchCommits(runId, runMeta)
    : await collectBranchCommitsFromGit(repoRoot, runMeta, runGit, {
        prUrl: normalizedPrUrl,
      })
  if (commits.length === 0 && normalizedPrUrl) {
    commits = deps.collectPrCommit
      ? await deps.collectPrCommit(normalizedPrUrl)
      : deps.collectBranchCommits
        ? []
        : await collectPrCommitFromGitHub(normalizedPrUrl, deps.runGh)
  }

  const initialInput: RunFinalizeInput = {
    ...(plan
      ? {
          plan: {
            folder: plan.folder,
            files: plan.files,
            ...(plan.lastImportedAt !== undefined
              ? { lastImportedAt: plan.lastImportedAt }
              : {}),
          },
          planFolder: plan.relativePath,
        }
      : resolvedPlan.missingFolder
        ? { planFolder: resolvedPlan.missingFolder }
        : parsed.planFolder
          ? { planFolder: parsed.planFolder }
          : {}),
    ...(normalizedPrUrl ? { prUrl: normalizedPrUrl } : {}),
    ...(pullRequest?.evidence ? { mergeEvidence: pullRequest.evidence } : {}),
    ...(pullRequest?.title ? { prTitle: pullRequest.title } : {}),
    ...(pullRequest?.body ? { prBody: pullRequest.body } : {}),
    ...(commits.length > 0 ? { commits } : {}),
    ...(parsed.completeBriefs ? { completeBriefs: parsed.completeBriefs } : {}),
    removePlanFolder: parsed.removePlanFolder,
    dryRun: parsed.dryRun,
  }

  // D10: deliver docs drafts saved while the docs service was down before
  // the server runs its docs check.
  const docsDrafts =
    !parsed.dryRun && deps.api.writeDocsUnits
      ? await retryDocsDrafts({
          root: cwd,
          runId,
          write: deps.api.writeDocsUnits,
        })
      : { delivered: [], remaining: [] }
  for (const file of docsDrafts.delivered)
    deps.print(`Delivered saved docs drafts: ${file}`)
  for (const item of docsDrafts.remaining)
    deps.print(`Docs drafts still saved: ${item.file} (${item.reason})`)

  const firstRes = await deps.api.finalize(
    deps.api.organizationId,
    runId,
    initialInput
  )
  if (firstRes.error) {
    deps.print(`Error [${firstRes.error.code}]: ${firstRes.error.message}`)
    if (isProjectsApiUnavailable(firstRes.error))
      deps.print(rerunAdvice(runId, args))
    return 1
  }

  const initial = firstRes.data
  const clientSteps: CleanupReceiptStep[] = []
  const remainingSet = new Set<string>([
    ...initial.remaining,
    ...docsDrafts.remaining.map((item) => `docs drafts ${item.file}`),
  ])
  const addRemaining = (item: string) => {
    if (item) remainingSet.add(item)
  }

  const serverStepByName = new Map(initial.steps.map((s) => [s.name, s]))
  const serverReceiptStep = serverStepByName.get('receipt')
  const serverReceiptRefused =
    !parsed.dryRun &&
    (initial.receipt === null || serverReceiptStep?.status === 'failed')
  const serverReceiptBlocker =
    serverReceiptStep?.detail ??
    'Run is not completed; refusing cleanup receipt and plan-folder removal.'
  const hasChildrenWork = initial.clientWork.some((w) => w.step === 'children')
  let childrenUnsettled =
    !hasChildrenWork && serverStepByName.get('children')?.status !== 'done'

  for (const item of initial.clientWork) {
    if (item.runId !== runId) {
      if (item.step === 'children') {
        childrenUnsettled = true
      }
      clientSteps.push({
        name: item.step,
        status: 'failed',
        detail: `Refused client work for wrong run ${item.runId} (expected ${runId}).`,
      })
      continue
    }

    if (item.step === 'children') {
      const hasAnyOpenChildren =
        item.openChildExecutionIds.length > 0 ||
        item.nonOwnedOpenChildExecutionIds.length > 0

      if (!hasAnyOpenChildren) {
        clientSteps.push({
          name: 'children',
          status: 'done',
          detail: 'No running child executions.',
        })
        continue
      }

      if (!selfExecutionId) {
        childrenUnsettled = true
        for (const id of [
          ...item.openChildExecutionIds,
          ...item.nonOwnedOpenChildExecutionIds,
        ]) {
          addRemaining(`execution:${id}`)
        }
        clientSteps.push({
          name: 'children',
          status: 'failed',
          detail:
            'PROJECTS_EXECUTION_ID is unset; refusing children step rather than risk cancelling self.',
        })
        continue
      }

      const ancestry = await collectSelfAndAncestors(deps.api, selfExecutionId)
      if (ancestry.incomplete) {
        childrenUnsettled = true
        for (const id of ancestry.excluded) {
          remainingSet.delete(`execution:${id}`)
        }
        for (const id of [
          ...item.openChildExecutionIds,
          ...item.nonOwnedOpenChildExecutionIds,
        ]) {
          if (!ancestry.excluded.has(id)) {
            addRemaining(`execution:${id}`)
          }
        }
        clientSteps.push({
          name: 'children',
          status: 'failed',
          detail: 'could not resolve own ancestry',
        })
        continue
      }

      const excludedSelf = ancestry.excluded
      for (const id of excludedSelf) {
        remainingSet.delete(`execution:${id}`)
      }
      const nonOwnedIds = item.nonOwnedOpenChildExecutionIds.filter(
        (id) => !excludedSelf.has(id)
      )
      for (const nonOwnedId of nonOwnedIds) {
        addRemaining(`execution:${nonOwnedId}`)
      }
      const targetOpen = item.openChildExecutionIds.filter(
        (id) => !excludedSelf.has(id)
      )
      const allowedSet = new Set(item.allExecutionIds)
      const candidates = targetOpen.filter((id) => allowedSet.has(id))
      const unregisteredIds = targetOpen.filter((id) => !allowedSet.has(id))

      if (nonOwnedIds.length > 0 || unregisteredIds.length > 0) {
        childrenUnsettled = true
      }

      if (candidates.length === 0 && unregisteredIds.length === 0) {
        if (nonOwnedIds.length > 0) {
          clientSteps.push({
            name: 'children',
            status: 'skipped',
            detail: `Kept ${nonOwnedIds.length} externally launched child execution(s) in remaining: ${nonOwnedIds.join(', ')}.`,
          })
        } else {
          clientSteps.push({
            name: 'children',
            status: 'done',
            detail: 'No running child executions.',
          })
        }
      } else if (parsed.dryRun) {
        clientSteps.push({
          name: 'children',
          status: 'skipped',
          detail: `Dry run: would cancel ${candidates.length} child execution(s)${candidates.length > 0 ? `: ${candidates.join(', ')}` : ''}${unregisteredIds.length > 0 ? `; would refuse ${unregisteredIds.length} unregistered child(ren): ${unregisteredIds.join(', ')}` : ''}.`,
        })
      } else {
        const recorded: string[] = []
        const failedIds: string[] = []
        const notOwnedIds: string[] = []
        for (const unregisteredId of unregisteredIds) {
          childrenUnsettled = true
          addRemaining(`execution:${unregisteredId}`)
          failedIds.push(unregisteredId)
          recorded.push(`${unregisteredId} (refused: not registered to run)`)
        }
        for (const childId of candidates) {
          let outcome: RunFinalizeChildCancelResult
          try {
            outcome = deps.cancelAndWaitChild
              ? await deps.cancelAndWaitChild(runId, childId)
              : deps.homeDir
                ? await cancelAndWaitChildOnDaemon(
                    deps.homeDir,
                    deps.api,
                    runId,
                    childId,
                    DEFAULT_CHILD_EXIT_TIMEOUT_MS,
                    deps.createDaemonClient
                      ? { createDaemonClient: deps.createDaemonClient }
                      : {}
                  )
                : {
                    status: 'failed' as const,
                    detail: 'no daemon client configured',
                  }
          } catch (err) {
            outcome = {
              status: 'failed',
              detail: err instanceof Error ? err.message : String(err),
            }
          }

          if (outcome.status === 'stopped') {
            recorded.push(`${childId} (stopped)`)
          } else if (outcome.status === 'already-exited') {
            recorded.push(`${childId} (already exited)`)
          } else if (outcome.status === 'not-owned') {
            childrenUnsettled = true
            notOwnedIds.push(childId)
            addRemaining(`execution:${childId}`)
            recorded.push(
              `${childId} (refused: ${outcome.detail ?? 'not owned by this run'})`
            )
          } else {
            childrenUnsettled = true
            addRemaining(`execution:${childId}`)
            failedIds.push(childId)
            recorded.push(
              `${childId} (${outcome.status}${outcome.detail ? `: ${outcome.detail}` : ''})`
            )
          }
        }

        if (failedIds.length > 0) {
          childrenUnsettled = true
          clientSteps.push({
            name: 'children',
            status: 'failed',
            detail: `Child executions: ${recorded.join(', ')}.`,
          })
        } else if (notOwnedIds.length > 0 || nonOwnedIds.length > 0) {
          childrenUnsettled = true
          const extraExternal =
            nonOwnedIds.length > 0
              ? `; kept ${nonOwnedIds.length} externally launched child execution(s) in remaining: ${nonOwnedIds.join(', ')}`
              : ''
          clientSteps.push({
            name: 'children',
            status: 'skipped',
            detail: `Handled ${candidates.length} child execution(s): ${recorded.join(', ')}${extraExternal}.`,
          })
        } else {
          clientSteps.push({
            name: 'children',
            status: 'done',
            detail: `Handled ${candidates.length} child execution(s): ${recorded.join(', ')}.`,
          })
        }
      }
    } else if (item.step === 'worktrees') {
      let worktrees: RunFinalizeWorktreeInfo[]
      try {
        worktrees = deps.listRunWorktrees
          ? await deps.listRunWorktrees(item.runId, item.executionIds)
          : deps.homeDir
            ? await listRunWorktreesFromHost(
                deps.homeDir,
                item.runId,
                item.executionIds
              )
            : []
      } catch (err) {
        clientSteps.push({
          name: 'worktrees',
          status: 'failed',
          detail: `Failed to list worktrees: ${err instanceof Error ? err.message : String(err)}`,
        })
        continue
      }
      const owned = worktrees.filter((wt) => wt.runId === runId)
      if (childrenUnsettled) {
        for (const wt of owned) {
          if (wt.exists !== false) addRemaining(wt.path)
        }
        clientSteps.push({
          name: 'worktrees',
          status: 'skipped',
          detail: 'Kept: child executions still running.',
        })
      } else if (owned.length === 0) {
        clientSteps.push({
          name: 'worktrees',
          status: 'done',
          detail: 'No worktrees registered to this run.',
        })
      } else {
        const removed: string[] = []
        const kept: string[] = []
        const errored: string[] = []
        for (const wt of owned) {
          if (wt.exists === false) {
            continue
          }
          if (
            wt.classification !== 'removable' ||
            wt.origin !== 'daemon' ||
            wt.sharedWithOtherRun
          ) {
            kept.push(wt.path)
            addRemaining(wt.path)
            continue
          }
          if (parsed.dryRun) {
            removed.push(wt.path)
            continue
          }
          let ok = false
          let errMsg: string | null = null
          try {
            ok = deps.removeWorktree
              ? await deps.removeWorktree({ path: wt.path, repo: wt.repo })
              : await removeWorktreeSafely({ path: wt.path, repo: wt.repo })
          } catch (err) {
            ok = false
            errMsg = err instanceof Error ? err.message : String(err)
          }
          if (ok) {
            removed.push(wt.path)
          } else {
            errored.push(errMsg ? `${wt.path} (${errMsg})` : wt.path)
            addRemaining(wt.path)
          }
        }
        if (errored.length > 0) {
          clientSteps.push({
            name: 'worktrees',
            status: 'failed',
            detail: `Removed ${removed.length} worktree(s); failed to remove ${errored.join(', ')}; ${kept.length + errored.length} remaining.`,
          })
        } else if (parsed.dryRun) {
          clientSteps.push({
            name: 'worktrees',
            status: 'skipped',
            detail: `Dry run: ${removed.length} removable, ${kept.length} remaining.`,
          })
        } else if (removed.length === 0 && kept.length > 0) {
          clientSteps.push({
            name: 'worktrees',
            status: 'skipped',
            detail: `Removed 0 worktree(s); ${kept.length} remaining (dirty, unpushed, attached, not daemon-owned, or shared).`,
          })
        } else {
          clientSteps.push({
            name: 'worktrees',
            status: 'done',
            detail: `Removed ${removed.length} worktree(s); ${kept.length} remaining.`,
          })
        }
      }

      // The head branch of a merged pull request is finished work, whoever
      // created its worktrees.
      const headBranch = pullRequest?.headBranch
      const baseBranch = pullRequest?.baseBranch
      if (
        pullRequest?.merged &&
        initial.prState === 'merged' &&
        headBranch &&
        baseBranch &&
        (await isPullRequestRepository(
          repoRoot,
          normalizedPrUrl,
          pullRequest.evidence !== null
        ))
      ) {
        const step = clientSteps[clientSteps.length - 1]!
        if (childrenUnsettled) {
          step.detail = `${step.detail} Merged branch ${headBranch}: kept, child executions still running.`
          continue
        }
        const cleanup = await removeMergedBranchWorktrees({
          repoRoot,
          headBranch,
          headOid: pullRequest.headOid,
          baseBranch,
          dryRun: parsed.dryRun,
          ...(deps.homeDir ? { homeDir: deps.homeDir } : {}),
          ownExecutionIds: new Set(selfExecutionId ? [selfExecutionId] : []),
          protectedPaths: new Set(
            owned.filter((wt) => wt.sharedWithOtherRun).map((wt) => wt.path)
          ),
          removeWorktree: deps.removeWorktree ?? removeWorktreeSafely,
        })
        for (const removedPath of cleanup.removed) {
          if (!parsed.dryRun) remainingSet.delete(removedPath)
        }
        for (const kept of cleanup.kept) {
          if (kept.reason !== 'main checkout') addRemaining(kept.path)
        }
        step.detail = `${step.detail} ${cleanup.detail}`
        if (step.status === 'skipped' && cleanup.removed.length > 0)
          step.status = parsed.dryRun ? 'skipped' : 'done'
      }
    } else if (item.step === 'temp') {
      let candidates: string[]
      try {
        candidates = deps.listRunTempPaths
          ? await deps.listRunTempPaths(item.runId, item.executionIds)
          : await listRunTempPathsFromHost(
              item.runId,
              item.executionIds,
              tmpRoot
            )
      } catch (err) {
        clientSteps.push({
          name: 'temp',
          status: 'failed',
          detail: `Failed to list temp paths: ${err instanceof Error ? err.message : String(err)}`,
        })
        continue
      }
      const ownedTemp = candidates.filter((candidate) =>
        isOwnedRunTempPath(candidate, runId, item.executionIds, tmpRoot)
      )
      if (childrenUnsettled) {
        for (const tempPath of ownedTemp) {
          addRemaining(tempPath)
        }
        clientSteps.push({
          name: 'temp',
          status: 'skipped',
          detail: 'Kept: child executions still running.',
        })
      } else if (ownedTemp.length === 0) {
        clientSteps.push({
          name: 'temp',
          status: 'done',
          detail:
            'No run-named temp entries found (cleanup applies only to run-named launcher entries).',
        })
      } else if (parsed.dryRun) {
        clientSteps.push({
          name: 'temp',
          status: 'skipped',
          detail: `Dry run: would remove ${ownedTemp.length} temp path(s).`,
        })
      } else {
        const removed: string[] = []
        const failedPaths: string[] = []
        for (const tempPath of ownedTemp) {
          const check = await safeTempEntry(tempPath, tmpRoot)
          if (check.action === 'missing') {
            continue
          }
          if (check.action === 'reject') {
            failedPaths.push(`${tempPath} (${check.reason})`)
            addRemaining(tempPath)
            continue
          }
          try {
            if (check.action === 'unlink-symlink') {
              await unlink(tempPath)
            } else if (deps.removeTempPath) {
              await deps.removeTempPath(tempPath)
            } else {
              await rm(tempPath, { recursive: true, force: true })
            }
            removed.push(tempPath)
          } catch (err) {
            failedPaths.push(
              `${tempPath} (${err instanceof Error ? err.message : String(err)})`
            )
            addRemaining(tempPath)
          }
        }
        if (failedPaths.length > 0) {
          clientSteps.push({
            name: 'temp',
            status: 'failed',
            detail: `Removed ${removed.length} temp path(s); failed to remove ${failedPaths.join(', ')}.`,
          })
        } else {
          clientSteps.push({
            name: 'temp',
            status: 'done',
            detail: `Removed ${removed.length} temp path(s).`,
          })
        }
      }
    } else if (item.step === 'plan-folder') {
      const planImportFailed =
        serverStepByName.get('plan-import')?.status === 'failed'
      const decisionsFailed =
        serverStepByName.get('decisions')?.status === 'failed'
      const blocked =
        item.blockedReason ??
        (planImportFailed || decisionsFailed
          ? 'plan-import or decisions failed; refusing to delete plan folder'
          : serverReceiptRefused
            ? serverReceiptBlocker
            : null)

      if (!item.folder) {
        clientSteps.push({
          name: 'plan-folder',
          status: 'skipped',
          detail: 'No plan folder identified.',
        })
      } else if (blocked) {
        addRemaining(item.folder)
        clientSteps.push({
          name: 'plan-folder',
          status: 'skipped',
          detail: `Kept ${item.folder}: ${blocked}.`,
        })
      } else if (childrenUnsettled) {
        addRemaining(item.folder)
        clientSteps.push({
          name: 'plan-folder',
          status: 'skipped',
          detail: 'Kept: child executions still running.',
        })
      } else if (!item.shouldRemove) {
        clientSteps.push({
          name: 'plan-folder',
          status: 'skipped',
          detail: `Kept ${item.folder} (PR state: ${item.prState ?? 'unknown'}).`,
        })
      } else if (parsed.dryRun) {
        clientSteps.push({
          name: 'plan-folder',
          status: 'skipped',
          detail: `Dry run: would delete ${item.folder}.`,
        })
      } else {
        const validated = validatePlanFolderPath(repoRoot, item.folder)
        if (!fs.existsSync(repoRoot)) {
          clientSteps.push({
            name: 'plan-folder',
            status: 'done',
            detail: `Plan folder ${item.folder} was removed with its merged worktree.`,
          })
        } else if (!validated.ok) {
          addRemaining(item.folder)
          clientSteps.push({
            name: 'plan-folder',
            status: 'failed',
            detail: validated.reason,
          })
        } else if (deps.removePlanFolder) {
          try {
            const outcome = await deps.removePlanFolder(
              validated.relativePath,
              runId
            )
            if (outcome.status === 'refused') {
              addRemaining(validated.relativePath)
              clientSteps.push({
                name: 'plan-folder',
                status: 'failed',
                detail:
                  outcome.detail ??
                  `Refused to delete ${validated.relativePath}.`,
              })
            } else if (outcome.status === 'already-removed') {
              clientSteps.push({
                name: 'plan-folder',
                status: 'done',
                detail: `Plan folder ${validated.relativePath} already removed.`,
              })
            } else {
              clientSteps.push({
                name: 'plan-folder',
                status: 'done',
                detail: `Deleted ${validated.relativePath}.`,
              })
            }
          } catch (err) {
            addRemaining(validated.relativePath)
            clientSteps.push({
              name: 'plan-folder',
              status: 'failed',
              detail: `Failed to delete ${validated.relativePath}: ${err instanceof Error ? err.message : String(err)}`,
            })
          }
        } else if (!fs.existsSync(validated.absolutePath)) {
          clientSteps.push({
            name: 'plan-folder',
            status: 'done',
            detail: `Plan folder ${validated.relativePath} already removed.`,
          })
        } else {
          const ownership = inspectPlanFolderOwnership(
            validated.absolutePath,
            runId
          )
          const importedThisRun =
            plan?.relativePath === validated.relativePath &&
            serverStepByName.get('plan-import')?.status === 'done'
          if (ownership.conflictRunId) {
            addRemaining(validated.relativePath)
            clientSteps.push({
              name: 'plan-folder',
              status: 'failed',
              detail: `Refused to delete ${validated.relativePath}: belongs to run ${ownership.conflictRunId}, not ${runId}.`,
            })
          } else if (!ownership.matches && !importedThisRun) {
            addRemaining(validated.relativePath)
            clientSteps.push({
              name: 'plan-folder',
              status: 'failed',
              detail: `Refused to delete ${validated.relativePath}: folder is not registered to run ${runId}.`,
            })
          } else {
            try {
              await rm(validated.absolutePath, { recursive: true, force: true })
              clientSteps.push({
                name: 'plan-folder',
                status: 'done',
                detail: `Deleted ${validated.relativePath}.`,
              })
            } catch (err) {
              addRemaining(validated.relativePath)
              clientSteps.push({
                name: 'plan-folder',
                status: 'failed',
                detail: `Failed to delete ${validated.relativePath}: ${err instanceof Error ? err.message : String(err)}`,
              })
            }
          }
        }
      }
    }
  }

  const remaining = [...remainingSet]
  const clientByName = new Map(clientSteps.map((s) => [s.name, s]))

  const mergedWithoutReceipt: CleanupReceiptStep[] = STEP_ORDER.filter(
    (name) =>
      name !== 'receipt' &&
      // The server sends a briefs step only when a Brief is open or held.
      (name !== 'briefs' || serverStepByName.has(name))
  ).map(
    (name) =>
      clientByName.get(name) ??
      serverStepByName.get(name) ?? {
        name,
        status: 'skipped',
        detail: 'Not run.',
      }
  )

  let receiptStep: CleanupReceiptStep = parsed.dryRun
    ? {
        name: 'receipt',
        status: 'skipped',
        // The server's detail says whether the Run would complete, and why not.
        detail:
          serverReceiptStep?.detail ?? 'Dry run: cleanup receipt not written.',
      }
    : serverReceiptRefused
      ? {
          name: 'receipt',
          status: 'failed',
          detail: serverReceiptBlocker,
        }
      : {
          name: 'receipt',
          status: 'done',
          detail: 'Wrote the cleanup receipt.',
        }

  let finalSteps: CleanupReceiptStep[] = [...mergedWithoutReceipt, receiptStep]

  if (!parsed.dryRun && !serverReceiptRefused) {
    const recovery = buildRunFinalizeRecovery(
      runId,
      finalSteps,
      remaining
    )
    try {
      const saved = await deps.api.upsertCleanupReceipt(
        deps.api.organizationId,
        runId,
        {
          steps: finalSteps,
          remaining,
          recovery,
        }
      )
      if (saved.error) {
        receiptStep = {
          name: 'receipt',
          status: 'failed',
          detail: `Failed to update cleanup receipt: ${saved.error.message}`,
        }
        finalSteps = [...mergedWithoutReceipt, receiptStep]
      } else {
        receiptStep = {
          name: 'receipt',
          status: 'done',
          detail: 'Wrote the cleanup receipt.',
        }
        finalSteps = [...mergedWithoutReceipt, receiptStep]
      }
    } catch (err) {
      receiptStep = {
        name: 'receipt',
        status: 'failed',
        detail: `Failed to update cleanup receipt: ${err instanceof Error ? err.message : String(err)}`,
      }
      finalSteps = [...mergedWithoutReceipt, receiptStep]
    }
  }

  for (const step of finalSteps) {
    deps.print(
      `${step.name}: ${step.status}${step.detail ? ` — ${step.detail}` : ''}`
    )
  }

  const anyFailed = finalSteps.some((s) => s.status === 'failed')
  return anyFailed ? 1 : 0
}

export async function commandRunFinalize(
  env: HostEnvironment,
  out: { log(message: string): void },
  args: string[]
): Promise<number> {
  const delegationApi = await resolveDelegationApi(env.homeDir)
  const api: RunFinalizeApi | null = delegationApi
    ? {
        organizationId: delegationApi.organizationId,
        finalize: (organizationId, runId, input) =>
          delegationApi.projects.workflows.runFinalize(organizationId, {
            runId,
            ...input,
          }),
        upsertCleanupReceipt: (organizationId, runId, input) =>
          delegationApi.projects.delivery.cleanupReceipts.upsert(
            organizationId,
            runId,
            input
          ),
        getRun: (organizationId, runId) =>
          delegationApi.projects.delivery.runs.retrieve(organizationId, runId),
        getExecution: (organizationId, executionId) =>
          delegationApi.projects.delivery.executions.retrieve(
            organizationId,
            executionId
          ),
        writeDocsUnits: async (projectRef, input) =>
          delegationApi.projects.docs.writeUnits(
            delegationApi.organizationId,
            projectRef,
            input as Parameters<
              typeof delegationApi.projects.docs.writeUnits
            >[2]
          ),
      }
    : null

  return runFinalizeCommand(args, {
    api,
    cwd: process.cwd(),
    homeDir: env.homeDir,
    print: (line) => out.log(line),
    // A parent override names another session, not the calling one.
    resolveCallingExecutionId: () =>
      resolveCallingExecutionId(env.homeDir, undefined, {
        env: { ...process.env, PROJECTS_PARENT_EXECUTION_ID: undefined },
      }),
  })
}
