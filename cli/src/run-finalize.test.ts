import { execFileSync } from 'node:child_process'
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { isolateChangesetsForPackages } from './changesets.js'
import { runCli } from './cli.js'
import {
  cancelAndWaitChildOnDaemon,
  collectBranchCommitsFromGit,
  collectPrCommitFromGitHub,
  isOwnedRunTempPath,
  listRunTempPathsFromHost,
  listRunWorktreesFromHost,
  parseGitHubPrUrl,
  parseRunFinalizeArgs,
  removeWorktreeSafely,
  resolveRunPlanFolderFromDisk,
  runFinalizeCommand,
  safeTempEntry,
  validatePlanFolderPath,
  type RunFinalizeApi,
  type RunFinalizeChildCancelResult,
} from './run-finalize.js'
import { runScopedTempPrefix } from './run-temp.js'
import type {
  CleanupReceipt,
  CleanupReceiptStep,
  RunFinalizeInput,
  RunFinalizeResult,
} from '@876/projects'
import type { DaemonClient } from '@876/projects/agent-daemon'

const tempDirs: string[] = []

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(path.join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  }).trim()
}

afterEach(() => {
  vi.restoreAllMocks()
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

const noGh = async () => ({ code: 1, stdout: '', missing: true })

function createFakeApi(
  options: {
    prState?: 'open' | 'merged' | 'closed' | null
    openChildExecutionIds?: string[]
    nonOwnedOpenChildExecutionIds?: string[]
    allExecutionIds?: string[]
    planImportStatus?: 'done' | 'skipped' | 'failed'
    decisionsStatus?: 'done' | 'skipped' | 'failed'
    docsCheckStatus?: 'done' | 'skipped' | 'failed'
    overrideClientRunId?: string
    overridePlanFolder?: string | null
    executions?: Record<
      string,
      {
        id: string
        runId: string
        parentExecutionId: string | null
        status: string
      }
    >
  } = {}
) {
  const finalizeCalls: { runId: string; input: RunFinalizeInput }[] = []
  const receiptUpserts: {
    runId: string
    steps: CleanupReceiptStep[]
    remaining?: string[]
    recovery?: string | null
  }[] = []
  let savedReceipt: CleanupReceipt | null = null

  const prState = options.prState === undefined ? 'merged' : options.prState
  const openChildExecutionIds = options.openChildExecutionIds ?? ['agex_child1']
  const nonOwnedOpenChildExecutionIds =
    options.nonOwnedOpenChildExecutionIds ?? []
  const allExecutionIds = options.allExecutionIds ?? [
    'agex_root',
    'agex_child1',
    ...nonOwnedOpenChildExecutionIds,
  ]
  const planImportStatus = options.planImportStatus ?? 'done'
  const decisionsStatus = options.decisionsStatus ?? 'done'
  const docsCheckStatus = options.docsCheckStatus ?? 'done'

  const api: RunFinalizeApi = {
    organizationId: 'org_test',
    async finalize(_orgId, runId, input) {
      finalizeCalls.push({ runId, input })
      const workRunId = options.overrideClientRunId ?? runId
      const folder =
        options.overridePlanFolder !== undefined
          ? options.overridePlanFolder
          : (input.planFolder ??
            (input.plan?.folder ? `plans/${input.plan.folder}` : null))
      const blocked =
        planImportStatus === 'failed' || decisionsStatus === 'failed'
      const shouldRemove = Boolean(
        folder && !blocked && (prState === 'merged' || input.removePlanFolder)
      )
      const steps: CleanupReceiptStep[] = [
        {
          name: 'plan-import',
          status: planImportStatus,
          detail:
            planImportStatus === 'failed'
              ? 'Plan import failed.'
              : 'Imported plan.',
        },
        {
          name: 'decisions',
          status: decisionsStatus,
          detail:
            decisionsStatus === 'failed'
              ? 'Missing decision D02.'
              : 'Confirmed decisions.',
        },
        {
          name: 'links',
          status: 'done',
          detail: `PR state: ${prState ?? 'unknown'}.`,
        },
        {
          name: 'docs-check',
          status: docsCheckStatus,
          detail:
            docsCheckStatus === 'failed'
              ? '1 open documentation requirement.'
              : 'All requirements met.',
        },
        {
          name: 'children',
          status: 'skipped',
          detail: 'Pending client cancellation.',
        },
        {
          name: 'worktrees',
          status: 'skipped',
          detail: 'Pending client worktree cleanup.',
        },
        {
          name: 'temp',
          status: 'skipped',
          detail: 'Pending client temp cleanup.',
        },
        {
          name: 'plan-folder',
          status: 'skipped',
          detail: 'Pending client deletion.',
        },
        {
          name: 'receipt',
          status: input.dryRun ? 'skipped' : 'done',
          detail: input.dryRun
            ? 'Dry run: cleanup receipt not written.'
            : 'Wrote cleanup receipt rcr_1.',
        },
      ]
      const remaining = nonOwnedOpenChildExecutionIds.map(
        (id) => `execution:${id}`
      )
      if (!input.dryRun) {
        savedReceipt = {
          object: 'projects.cleanup-receipt',
          id: savedReceipt?.id ?? 'rcr_1',
          tenantId: 'ten_1',
          runId,
          steps,
          remaining,
          recovery: null,
          createdAt: savedReceipt?.createdAt ?? 1000,
          updatedAt: 1000,
        }
      }
      const data: RunFinalizeResult = {
        runId,
        dryRun: Boolean(input.dryRun),
        prState,
        steps,
        clientWork: [
          {
            step: 'children',
            runId: workRunId,
            openChildExecutionIds,
            nonOwnedOpenChildExecutionIds,
            allExecutionIds,
          },
          {
            step: 'worktrees',
            runId: workRunId,
            executionIds: allExecutionIds,
          },
          {
            step: 'temp',
            runId: workRunId,
            executionIds: allExecutionIds,
          },
          {
            step: 'plan-folder',
            runId: workRunId,
            folder,
            shouldRemove,
            prState,
            removePlanFolder: Boolean(input.removePlanFolder),
            blockedReason: blocked
              ? 'plan-import or decisions failed; refusing to delete plan folder'
              : null,
          },
        ],
        remaining,
        recovery: null,
        receipt: input.dryRun ? null : savedReceipt,
      }
      return { data, error: null }
    },
    async upsertCleanupReceipt(_orgId, runId, input) {
      receiptUpserts.push({ runId, ...input })
      savedReceipt = {
        object: 'projects.cleanup-receipt',
        id: savedReceipt?.id ?? 'rcr_1',
        tenantId: 'ten_1',
        runId,
        steps: input.steps,
        remaining: input.remaining ?? [],
        recovery: input.recovery ?? null,
        createdAt: savedReceipt?.createdAt ?? 1000,
        updatedAt: 1005,
      }
      return { data: savedReceipt, error: null }
    },
    async getExecution(_orgId, executionId) {
      const configured = options.executions?.[executionId]
      if (configured) return { data: configured, error: null }
      return {
        data: {
          id: executionId,
          runId: 'imprun_1',
          parentExecutionId: executionId === 'agex_root' ? null : 'agex_root',
          status: 'running',
        },
        error: null,
      }
    },
  }

  return { api, finalizeCalls, receiptUpserts }
}

describe('parseRunFinalizeArgs and CLI routing', () => {
  it('parses valid flags, rejects missing --run or unknown options, and handles --help', () => {
    expect(parseRunFinalizeArgs([])).toMatchObject({
      error: expect.stringContaining('Pass --run <id>'),
    })
    expect(
      parseRunFinalizeArgs(['--pr', 'https://github.com/876/repo/pull/42'])
    ).toEqual({
      prUrl: 'https://github.com/876/repo/pull/42',
      removePlanFolder: false,
      dryRun: false,
    })
    expect(parseRunFinalizeArgs(['--run'])).toHaveProperty('error')
    expect(parseRunFinalizeArgs(['--run', 'imprun_1', '--bogus'])).toHaveProperty(
      'error'
    )
    expect(parseRunFinalizeArgs(['--help'])).toEqual({ help: true })
    expect(
      parseRunFinalizeArgs([
        '--run',
        'imprun_1',
        '--pr',
        'https://github.com/876/repo/pull/42',
        '--plan',
        'plans/my-slug',
        '--remove-plan-folder',
        '--dry-run',
      ])
    ).toEqual({
      runId: 'imprun_1',
      prUrl: 'https://github.com/876/repo/pull/42',
      planFolder: 'plans/my-slug',
      removePlanFolder: true,
      dryRun: true,
    })
  })

  it('routes eight76 run finalize through cli.ts', async () => {
    const homeDir = makeTempDir('eight76-cli-route-')
    const lines: string[] = []
    const code = await runCli(
      ['run', 'finalize', '--help'],
      { homeDir, pathDirs: [], platform: 'linux', pathSeparator: ':' },
      { log: (line) => lines.push(line) }
    )
    expect(code).toBe(0)
    expect(lines[0]).toContain('Usage: eight76 run finalize [--run <id>]')
  })
})

describe('safety guards: temp paths and plan folders', () => {
  it('matches only exact launcher-named run/execution IDs inside tmpRoot and refuses collisions/traversal', () => {
    expect(
      isOwnedRunTempPath('/tmp/eight76-deploy-imprun_1-aBc123', 'imprun_1', [
        'agex_child1',
      ])
    ).toBe(true)
    expect(
      isOwnedRunTempPath('/tmp/eight76-prepare-at-imprun_1-xYz789', 'imprun_1', [
        'agex_child1',
      ])
    ).toBe(true)
    expect(
      isOwnedRunTempPath('/tmp/eight76-pack-agex_child1-123456', 'imprun_1', [
        'agex_child1',
      ])
    ).toBe(true)
    expect(
      isOwnedRunTempPath('/tmp/eight76-changesets-imprun_1-qWeRtY', 'imprun_1', [
        'agex_child1',
      ])
    ).toBe(true)
    // Prefix collision: imprun_10 must NEVER match imprun_1!
    expect(
      isOwnedRunTempPath('/tmp/eight76-deploy-imprun_10-aBc123', 'imprun_1', [
        'agex_child1',
      ])
    ).toBe(false)
    expect(
      isOwnedRunTempPath('/tmp/eight76-pack-agex_child12-123456', 'imprun_1', [
        'agex_child1',
      ])
    ).toBe(false)
    // Unscoped launcher dirs (no run/execution id) and non-launcher prefixes must be refused
    expect(
      isOwnedRunTempPath('/tmp/eight76-deploy-aBc123', 'imprun_1', [])
    ).toBe(false)
    expect(
      isOwnedRunTempPath('/tmp/eight76-imprun_1-env.sh', 'imprun_1', [])
    ).toBe(false)
    expect(
      isOwnedRunTempPath('/tmp/eight76-unknown-imprun_1-aBc123', 'imprun_1', [])
    ).toBe(false)
    expect(
      isOwnedRunTempPath('/tmp/notes-imprun_1.txt', 'imprun_1', [])
    ).toBe(false)
    expect(
      isOwnedRunTempPath('/tmp/eight76-deploy-imprun_1-abc/nested.log', 'imprun_1', [])
    ).toBe(false)
    expect(
      isOwnedRunTempPath('/tmp/eight76-deploy-imprun_other-abc123', 'imprun_1', [])
    ).toBe(false)
    expect(
      isOwnedRunTempPath('/tmp/imprun_1/../../etc/passwd', 'imprun_1', [])
    ).toBe(false)
    expect(
      isOwnedRunTempPath('/var/tmp/eight76-deploy-imprun_1-abc123', 'imprun_1', [])
    ).toBe(false)
  })

  it('safeTempEntry enforces uid ownership, regular file/dir type, parent containment, and unlink-only for outside symlinks', async () => {
    const sandbox = makeTempDir('eight76-safe-temp-')
    const fakeTmp = path.join(sandbox, 'tmp')
    const outside = path.join(sandbox, 'outside')
    mkdirSync(fakeTmp, { recursive: true })
    mkdirSync(outside, { recursive: true })
    const file = path.join(fakeTmp, 'eight76-deploy-imprun_1-abc123')
    writeFileSync(file, 'export A=1\n')
    const outsideLink = path.join(fakeTmp, 'eight76-pack-imprun_1-link01')
    symlinkSync(outside, outsideLink)

    const ok = await safeTempEntry(file, fakeTmp)
    expect(ok).toMatchObject({ safe: true, action: 'rm' })

    const wrongUid = await safeTempEntry(file, fakeTmp, {
      getuid: () => 999_999,
    })
    expect(wrongUid).toMatchObject({ safe: false, action: 'reject' })

    const fifoCheck = await safeTempEntry(file, fakeTmp, {
      lstatFn: (async () => ({
        uid: process.getuid ? process.getuid() : 0,
        isSymbolicLink: () => false,
        isFile: () => false,
        isDirectory: () => false,
      })) as unknown as NonNullable<
        Parameters<typeof safeTempEntry>[2]
      >['lstatFn'],
    })
    expect(fifoCheck).toMatchObject({ safe: false, action: 'reject' })

    const linkCheck = await safeTempEntry(outsideLink, fakeTmp)
    expect(linkCheck).toMatchObject({
      safe: false,
      action: 'unlink-symlink',
    })

    // Non-symlink whose resolved parent escapes tmpRoot is rejected
    const escapeParentDir = path.join(fakeTmp, 'dir-link')
    symlinkSync(outside, escapeParentDir)
    const outsideFile = path.join(outside, 'eight76-imprun_1.txt')
    writeFileSync(outsideFile, 'secret\n')
    const escaped = await safeTempEntry(
      path.join(escapeParentDir, 'eight76-imprun_1.txt'),
      fakeTmp
    )
    expect(escaped).toMatchObject({ safe: false, action: 'reject' })
  })

  it('validates plan folders strictly inside <repoRoot>/plans/<slug> and blocks traversal or symlinks', () => {
    const repo = makeTempDir('eight76-plan-guard-')
    const outside = makeTempDir('eight76-outside-')
    mkdirSync(path.join(repo, 'plans', 'good-slug'), { recursive: true })
    symlinkSync(outside, path.join(repo, 'plans', 'escape-link'))

    expect(validatePlanFolderPath(repo, 'plans/good-slug')).toMatchObject({
      ok: true,
      folderName: 'good-slug',
      relativePath: 'plans/good-slug',
    })
    expect(validatePlanFolderPath(repo, 'good-slug')).toMatchObject({
      ok: true,
      folderName: 'good-slug',
    })
    expect(validatePlanFolderPath(repo, 'plans').ok).toBe(false)
    expect(validatePlanFolderPath(repo, 'src').ok).toBe(false)
    expect(validatePlanFolderPath(repo, '../outside').ok).toBe(false)
    expect(validatePlanFolderPath(repo, 'plans/a/b').ok).toBe(false)
    expect(validatePlanFolderPath(repo, 'plans/escape-link').ok).toBe(false)
  })

  it('auto-discovers only the plan folder naming this exact Run and refuses another run folder', () => {
    const repo = makeTempDir('eight76-plan-discover-')
    mkdirSync(path.join(repo, 'plans', 'mine'), { recursive: true })
    mkdirSync(path.join(repo, 'plans', 'theirs'), { recursive: true })
    writeFileSync(
      path.join(repo, 'plans', 'mine', 'plan.md'),
      '# Mine\n\nIssue: PROJ-1 · Run: imprun_100\n'
    )
    writeFileSync(
      path.join(repo, 'plans', 'theirs', 'plan.md'),
      '# Theirs\n\nIssue: PROJ-2 · Run: imprun_200\n'
    )

    const found = resolveRunPlanFolderFromDisk(repo, 'imprun_100')
    expect(found.error).toBeUndefined()
    expect(found.folder?.relativePath).toBe('plans/mine')

    const wrongExplicit = resolveRunPlanFolderFromDisk(
      repo,
      'imprun_100',
      'plans/theirs'
    )
    expect(wrongExplicit.error).toContain('belongs to run imprun_200')
  })
})

describe('real git worktrees safety', () => {
  it('removes ONLY a clean linked worktree registered to this Run whose HEAD is on the remote; keeps dirty, unpushed, and other-run worktrees', async () => {
    const sandbox = makeTempDir('eight76-wt-test-')
    const homeDir = path.join(sandbox, 'home')
    const remote = path.join(sandbox, 'origin.git')
    const repo = path.join(sandbox, 'repo')
    mkdirSync(homeDir, { recursive: true })
    mkdirSync(remote, { recursive: true })
    mkdirSync(repo, { recursive: true })

    git(remote, 'init', '--bare', '-b', 'main')
    git(repo, 'init', '-b', 'main')
    git(repo, 'config', 'user.email', 'test@876.test')
    git(repo, 'config', 'user.name', 'Test')
    writeFileSync(path.join(repo, 'README.md'), 'init\n')
    git(repo, 'add', '.')
    git(repo, 'commit', '-m', 'init')
    git(repo, 'remote', 'add', 'origin', remote)
    git(repo, 'push', '-u', 'origin', 'main')

    // 1. Clean + pushed worktree for imprun_1 (SHOULD be removed)
    const wtCleanPushed = path.join(sandbox, 'wt-clean-pushed')
    git(repo, 'worktree', 'add', '-b', 'feat-pushed', wtCleanPushed)
    writeFileSync(path.join(wtCleanPushed, 'a.txt'), 'pushed\n')
    git(wtCleanPushed, 'add', '.')
    git(wtCleanPushed, 'commit', '-m', 'pushed work')
    git(wtCleanPushed, 'push', '-u', 'origin', 'feat-pushed')

    // 2. Clean + UNPUSHED worktree for imprun_1 (MUST stay in remaining)
    const wtUnpushed = path.join(sandbox, 'wt-unpushed')
    git(repo, 'worktree', 'add', '-b', 'feat-unpushed', wtUnpushed)
    writeFileSync(path.join(wtUnpushed, 'b.txt'), 'local only\n')
    git(wtUnpushed, 'add', '.')
    git(wtUnpushed, 'commit', '-m', 'unpushed local commit')

    // 3. Dirty worktree for imprun_1 (MUST stay in remaining)
    const wtDirty = path.join(sandbox, 'wt-dirty')
    git(repo, 'worktree', 'add', '-b', 'feat-dirty', wtDirty)
    writeFileSync(path.join(wtDirty, 'dirty.txt'), 'uncommitted\n')

    // 4. Clean + pushed worktree for ANOTHER run imprun_2 (MUST NOT be touched)
    const wtOtherRun = path.join(sandbox, 'wt-other-run')
    git(repo, 'worktree', 'add', '-b', 'feat-other', wtOtherRun)
    git(wtOtherRun, 'push', '-u', 'origin', 'feat-other')

    // 5. Nested worktree inside <repo>/.worktrees/nested-pushed (F08 + F13: MUST resolve to linked worktree & be removed)
    const wtNested = path.join(repo, '.worktrees', 'nested-pushed')
    mkdirSync(path.join(repo, '.worktrees'), { recursive: true })
    git(repo, 'worktree', 'add', '-b', 'feat-nested', wtNested)
    writeFileSync(path.join(wtNested, 'nested.txt'), 'nested\n')
    git(wtNested, 'add', '.')
    git(wtNested, 'commit', '-m', 'nested pushed work')
    git(wtNested, 'push', '-u', 'origin', 'feat-nested')

    // 6. Clean + pushed worktree SHARED with another run imprun_2 (F13: MUST stay in remaining)
    const wtShared = path.join(sandbox, 'wt-shared')
    git(repo, 'worktree', 'add', '-b', 'feat-shared', wtShared)
    writeFileSync(path.join(wtShared, 'shared.txt'), 'shared\n')
    git(wtShared, 'add', '.')
    git(wtShared, 'commit', '-m', 'shared pushed work')
    git(wtShared, 'push', '-u', 'origin', 'feat-shared')

    // 7. Pinned .projects-source worktree (F07: cleanup.ts marks pinned as unknown -> MUST stay in remaining)
    const wtPinned = path.join(sandbox, '.projects-source', 'pin-1')
    mkdirSync(path.join(sandbox, '.projects-source'), { recursive: true })
    git(repo, 'worktree', 'add', '-b', 'feat-pinned', wtPinned)
    git(wtPinned, 'push', '-u', 'origin', 'feat-pinned')

    // Write daemon state journal registering these worktrees
    const daemonDir = path.join(homeDir, '.876', 'daemon')
    mkdirSync(daemonDir, { recursive: true })
    const makeEntry = (
      id: string,
      runId: string,
      executionId: string,
      cwd: string
    ) => ({
      id,
      managed: true,
      phase: 'finalized',
      pid: null,
      startTime: null,
      executionId,
      parentExecutionId: null,
      briefId: null,
      nativeRef: null,
      cwd,
      registeredAt: 1,
      spawnedAt: 1,
      baseline: null,
      launch: {
        runId,
        command: ['node'],
        maxRuntimeMs: null,
        after: [],
        minMemoryMb: 0,
        profile: null,
        harness: null,
        model: null,
        account: null,
        reportPath: null,
      },
      deadlineAt: null,
      startupUnconfirmed: false,
      sharedTree: false,
      exit: { at: 2, code: 0, known: true, signal: null, cause: 'exit', detail: null },
      recoveryReportId: null,
      reportReadyAt: null,
      runtimeStatus: 'exited',
      endReason: null,
      reportId: null,
      seq: 1,
      finalizedAt: 2,
    })

    writeFileSync(
      path.join(daemonDir, 'state.json'),
      JSON.stringify({
        eventSeq: 5,
        entries: {
          e_main: makeEntry('e_main', 'imprun_1', 'agex_main', repo),
          e1: makeEntry('e1', 'imprun_1', 'agex_1', wtCleanPushed),
          e2: makeEntry('e2', 'imprun_1', 'agex_2', wtUnpushed),
          e3: makeEntry('e3', 'imprun_1', 'agex_3', wtDirty),
          e4: makeEntry('e4', 'imprun_2', 'agex_other', wtOtherRun),
          e5: makeEntry('e5', 'imprun_1', 'agex_5', wtNested),
          e6a: makeEntry('e6a', 'imprun_1', 'agex_6a', wtShared),
          e6b: makeEntry('e6b', 'imprun_2', 'agex_6b', wtShared),
          e7: makeEntry('e7', 'imprun_1', 'agex_7', wtPinned),
        },
      })
    )
    writeFileSync(
      path.join(daemonDir, 'owned-worktrees.json'),
      JSON.stringify([
        { path: wtCleanPushed, repo, branch: 'feat-pushed' },
        { path: wtUnpushed, repo, branch: 'feat-unpushed' },
        { path: wtDirty, repo, branch: 'feat-dirty' },
        { path: wtOtherRun, repo, branch: 'feat-other' },
        { path: wtNested, repo, branch: 'feat-nested' },
        { path: wtShared, repo, branch: 'feat-shared' },
        { path: wtPinned, repo, branch: 'feat-pinned' },
      ])
    )

    const discovered = await listRunWorktreesFromHost(
      homeDir,
      'imprun_1',
      ['agex_main', 'agex_1', 'agex_2', 'agex_3', 'agex_5', 'agex_6a', 'agex_7'],
      { readProc: async () => new Map() }
    )

    // Main checkout and imprun_2's unshared worktree are excluded; nested worktree IS discovered
    expect(discovered.map((w) => w.path).sort()).toEqual(
      [wtCleanPushed, wtDirty, wtNested, wtPinned, wtShared, wtUnpushed].sort()
    )
    expect(discovered.find((w) => w.path === wtCleanPushed)).toMatchObject({
      classification: 'removable',
      sharedWithOtherRun: false,
    })
    expect(discovered.find((w) => w.path === wtNested)).toMatchObject({
      classification: 'removable',
      sharedWithOtherRun: false,
    })
    expect(discovered.find((w) => w.path === wtUnpushed)).toMatchObject({
      classification: 'unknown',
    })
    expect(discovered.find((w) => w.path === wtDirty)).toMatchObject({
      classification: 'dirty',
    })
    expect(discovered.find((w) => w.path === wtShared)).toMatchObject({
      classification: 'removable',
      sharedWithOtherRun: true,
    })
    expect(discovered.find((w) => w.path === wtPinned)).toMatchObject({
      classification: 'unknown',
    })

    const { api, receiptUpserts } = createFakeApi({
      prState: 'open',
      openChildExecutionIds: [],
      allExecutionIds: [
        'agex_main',
        'agex_1',
        'agex_2',
        'agex_3',
        'agex_5',
        'agex_6a',
        'agex_7',
      ],
    })
    const lines: string[] = []
    const code = await runFinalizeCommand(['--run', 'imprun_1'], {
      api,
      cwd: repo,
      homeDir,
      tmpRoot: path.join(sandbox, 'empty-tmp'),
      print: (line) => lines.push(line),
      collectBranchCommits: () => [],
      listRunWorktrees: (rId, execIds) =>
        listRunWorktreesFromHost(homeDir, rId, execIds, {
          readProc: async () => new Map(),
        }),
      removeWorktree: (wt) => removeWorktreeSafely(wt),
    })

    expect(code).toBe(0)
    expect(existsSync(wtCleanPushed)).toBe(false)
    expect(existsSync(wtNested)).toBe(false)
    expect(existsSync(wtUnpushed)).toBe(true)
    expect(existsSync(wtDirty)).toBe(true)
    expect(existsSync(wtShared)).toBe(true)
    expect(existsSync(wtPinned)).toBe(true)
    expect(existsSync(wtOtherRun)).toBe(true)
    expect(existsSync(repo)).toBe(true)
    expect(receiptUpserts).toHaveLength(1)
    expect(receiptUpserts[0]!.remaining?.sort()).toEqual(
      [wtDirty, wtPinned, wtShared, wtUnpushed].sort()
    )
  })
})

describe('runFinalizeCommand with no answer from the server', () => {
  it.each(['network/timeout', 'network/offline', 'projects/api-unavailable'])(
    'tells the operator to rerun on %s',
    async (code) => {
      const { api, receiptUpserts } = createFakeApi()
      const lines: string[] = []
      const exit = await runFinalizeCommand(
        ['--pr', 'https://github.com/876/repo/pull/42'],
        {
          api: {
            ...api,
            finalize: async () => ({
              data: null,
              error: { code, message: 'gone' },
            }),
            getExecution: async () => ({
              data: { id: 'agex_root', runId: 'imprun_1' } as never,
              error: null,
            }),
          },
          runGh: noGh,
          cwd: makeTempDir('eight76-rerun-'),
          selfExecutionId: 'agex_root',
          print: (line) => lines.push(line),
          collectBranchCommits: () => [],
        }
      )

      expect(exit).toBe(1)
      expect(lines.at(-1)).toContain(
        'Rerun: eight76 run finalize --run imprun_1 --pr https://github.com/876/repo/pull/42\n'
      )
      expect(lines.at(-1)).toContain('by hand')
      expect(receiptUpserts).toHaveLength(0)
    }
  )

  it('gives no rerun advice for a refusal', async () => {
    const { api } = createFakeApi()
    const lines: string[] = []
    await runFinalizeCommand(['--run', 'imprun_1'], {
      api: {
        ...api,
        finalize: async () => ({
          data: null,
          error: { code: 'projects/run-not-found', message: 'No such Run.' },
        }),
      },
      runGh: noGh,
      cwd: makeTempDir('eight76-rerun-'),
      selfExecutionId: 'agex_root',
      print: (line) => lines.push(line),
      collectBranchCommits: () => [],
    })

    expect(lines.at(-1)).toBe('Error [projects/run-not-found]: No such Run.')
  })
})

describe('runFinalizeCommand end-to-end with fake API', () => {
  it('calls workflow once, performs steps 5-8 locally, posts receipt back, prints one line per step, and is safe to run twice', async () => {
    const sandbox = makeTempDir('eight76-e2e-')
    const repo = path.join(sandbox, 'repo')
    const fakeTmp = path.join(sandbox, 'tmp')
    mkdirSync(path.join(repo, 'plans', 'demo'), { recursive: true })
    mkdirSync(fakeTmp, { recursive: true })
    writeFileSync(
      path.join(repo, 'plans', 'demo', 'plan.md'),
      '# Demo\n\nRun: imprun_1\n'
    )
    const runDeployDir = mkdtempSync(
      path.join(fakeTmp, runScopedTempPrefix('deploy', { PROJECTS_RUN_ID: 'imprun_1' }))
    )
    const childPackDir = mkdtempSync(
      path.join(
        fakeTmp,
        runScopedTempPrefix('pack', { PROJECTS_EXECUTION_ID: 'agex_child1' })
      )
    )
    const collidingDir = mkdtempSync(
      path.join(fakeTmp, runScopedTempPrefix('deploy', { PROJECTS_RUN_ID: 'imprun_10' }))
    )
    const otherRunDir = mkdtempSync(
      path.join(
        fakeTmp,
        runScopedTempPrefix('deploy', { PROJECTS_RUN_ID: 'imprun_other' })
      )
    )

    const { api, finalizeCalls, receiptUpserts } = createFakeApi({
      prState: 'merged',
      openChildExecutionIds: ['agex_child1'],
      allExecutionIds: ['agex_root', 'agex_child1'],
    })
    const cancelled: string[] = []
    const lines: string[] = []

    const code1 = await runFinalizeCommand(
      ['--run', 'imprun_1', '--pr', 'https://github.com/876/repo/pull/42'],
      {
        api,
        runGh: noGh,
        cwd: repo,
        tmpRoot: fakeTmp,
        selfExecutionId: 'agex_root',
        print: (line) => lines.push(line),
        collectBranchCommits: () => [],
        cancelAndWaitChild: async (_runId, childId): Promise<RunFinalizeChildCancelResult> => {
          cancelled.push(childId)
          return { status: 'stopped' }
        },
        listRunWorktrees: () => [],
        listRunTempPaths: (rId, execIds) =>
          listRunTempPathsFromHost(rId, execIds, fakeTmp),
      }
    )

    expect(code1).toBe(0)
    expect(finalizeCalls).toHaveLength(1)
    expect(receiptUpserts).toHaveLength(1)
    expect(cancelled).toEqual(['agex_child1'])
    expect(existsSync(runDeployDir)).toBe(false)
    expect(existsSync(childPackDir)).toBe(false)
    // Prefix collision and other-run dirs stay untouched!
    expect(existsSync(collidingDir)).toBe(true)
    expect(existsSync(otherRunDir)).toBe(true)
    // Plan folder deleted because PR is merged
    expect(existsSync(path.join(repo, 'plans', 'demo'))).toBe(false)
    // Prints one line per step
    expect(lines.filter((l) => !l.includes('merge evidence'))).toHaveLength(12)
    expect(
      lines
        .filter((l) => !l.includes('merge evidence'))
        .map((l) => l.split(':')[0])
    ).toEqual([
      'plan-import',
      'decisions',
      'links',
      'docs-check',
      'issues',
      'goals',
      'sessions',
      'children',
      'worktrees',
      'temp',
      'plan-folder',
      'receipt',
    ])

    // Re-running finalize a second time is completely idempotent!
    const lines2: string[] = []
    const { api: api2 } = createFakeApi({
      prState: 'merged',
      openChildExecutionIds: [],
      allExecutionIds: ['agex_root', 'agex_child1'],
    })
    const code2 = await runFinalizeCommand(
      ['--run', 'imprun_1', '--plan', 'plans/demo'],
      {
        api: api2,
        cwd: repo,
        tmpRoot: fakeTmp,
        print: (line) => lines2.push(line),
        collectBranchCommits: () => [],
        listRunWorktrees: () => [],
        listRunTempPaths: (rId, execIds) =>
          listRunTempPathsFromHost(rId, execIds, fakeTmp),
      }
    )
    expect(code2).toBe(0)
    expect(lines2).toHaveLength(12)
    expect(lines2.find((l) => l.startsWith('plan-folder:'))).toContain(
      'already removed'
    )
  })

  it('refuses to delete plan folder when plan-import or decisions failed, even if PR is merged', async () => {
    const sandbox = makeTempDir('eight76-block-del-')
    const repo = path.join(sandbox, 'repo')
    mkdirSync(path.join(repo, 'plans', 'demo'), { recursive: true })
    writeFileSync(
      path.join(repo, 'plans', 'demo', 'plan.md'),
      '# Demo\n\nRun: imprun_1\n'
    )

    const { api, receiptUpserts } = createFakeApi({
      prState: 'merged',
      openChildExecutionIds: [],
      decisionsStatus: 'failed',
    })
    const lines: string[] = []

    const code = await runFinalizeCommand(
      ['--run', 'imprun_1', '--remove-plan-folder'],
      {
        api,
        cwd: repo,
        tmpRoot: path.join(sandbox, 'tmp'),
        print: (line) => lines.push(line),
        collectBranchCommits: () => [],
        listRunWorktrees: () => [],
      }
    )

    expect(code).toBe(1)
    expect(existsSync(path.join(repo, 'plans', 'demo'))).toBe(true)
    expect(receiptUpserts[0]!.remaining).toContain('plans/demo')
  })

  it('performs zero mutations in --dry-run mode and does not post receipt updates', async () => {
    const sandbox = makeTempDir('eight76-dryrun-')
    const repo = path.join(sandbox, 'repo')
    const fakeTmp = path.join(sandbox, 'tmp')
    mkdirSync(path.join(repo, 'plans', 'demo'), { recursive: true })
    mkdirSync(fakeTmp, { recursive: true })
    writeFileSync(
      path.join(repo, 'plans', 'demo', 'plan.md'),
      '# Demo\n\nRun: imprun_1\n'
    )
    const dryRunTempDir = mkdtempSync(
      path.join(fakeTmp, runScopedTempPrefix('deploy', { PROJECTS_RUN_ID: 'imprun_1' }))
    )

    const { api, finalizeCalls, receiptUpserts } = createFakeApi({
      prState: 'merged',
      openChildExecutionIds: ['agex_child1'],
    })
    const cancelAndWaitChild = vi.fn()
    const removeWorktree = vi.fn()
    const lines: string[] = []

    const code = await runFinalizeCommand(['--run', 'imprun_1', '--dry-run'], {
      api,
      cwd: repo,
      tmpRoot: fakeTmp,
      selfExecutionId: 'agex_root',
      print: (line) => lines.push(line),
      collectBranchCommits: () => [],
      cancelAndWaitChild,
      listRunWorktrees: () => [
        {
          path: '/worktrees/clean',
          repo,
          runId: 'imprun_1',
          classification: 'removable',
          origin: 'daemon',
        },
      ],
      removeWorktree,
      listRunTempPaths: (rId, execIds) =>
        listRunTempPathsFromHost(rId, execIds, fakeTmp),
    })

    expect(code).toBe(0)
    expect(finalizeCalls).toHaveLength(1)
    expect(receiptUpserts).toHaveLength(0)
    expect(cancelAndWaitChild).not.toHaveBeenCalled()
    expect(removeWorktree).not.toHaveBeenCalled()
    expect(existsSync(dryRunTempDir)).toBe(true)
    expect(existsSync(path.join(repo, 'plans', 'demo'))).toBe(true)
    expect(lines).toHaveLength(12)
    expect(lines.find((l) => l.startsWith('receipt:'))).toContain('skipped')
  })

  it('refuses clientWork belonging to a different run and refuses deleting an unregistered plan folder', async () => {
    const sandbox = makeTempDir('eight76-wrong-run-')
    const repo = path.join(sandbox, 'repo')
    mkdirSync(path.join(repo, 'plans', 'unrelated'), { recursive: true })
    writeFileSync(
      path.join(repo, 'plans', 'unrelated', 'plan.md'),
      '# Unrelated plan with no run id\n'
    )

    const { api } = createFakeApi({
      prState: 'merged',
      openChildExecutionIds: ['agex_child1'],
      overrideClientRunId: 'imprun_wrong',
    })
    const cancelAndWaitChild = vi.fn()
    const lines: string[] = []

    const code = await runFinalizeCommand(['--run', 'imprun_1'], {
      api,
      cwd: repo,
      tmpRoot: path.join(sandbox, 'tmp'),
      print: (line) => lines.push(line),
      collectBranchCommits: () => [],
      cancelAndWaitChild,
    })

    expect(code).toBe(1)
    expect(cancelAndWaitChild).not.toHaveBeenCalled()
    expect(lines.find((l) => l.startsWith('children:'))).toContain(
      'Refused client work for wrong run imprun_wrong'
    )

    // Also test a rogue server response trying to delete an unregistered plan folder
    const { api: apiRogue } = createFakeApi({
      prState: 'merged',
      openChildExecutionIds: [],
      overridePlanFolder: 'plans/unrelated',
    })
    const linesRogue: string[] = []
    const codeRogue = await runFinalizeCommand(['--run', 'imprun_1'], {
      api: apiRogue,
      cwd: repo,
      tmpRoot: path.join(sandbox, 'tmp'),
      print: (line) => linesRogue.push(line),
      collectBranchCommits: () => [],
      listRunWorktrees: () => [],
    })
    expect(codeRogue).toBe(1)
    expect(existsSync(path.join(repo, 'plans', 'unrelated'))).toBe(true)
    expect(linesRogue.find((l) => l.startsWith('plan-folder:'))).toContain(
      'not registered to run imprun_1'
    )
  })
})

describe('deletion safety regressions (F01, F02, F04, F05, F06, F09, F13)', () => {
  it('F01: cancelAndWaitChildOnDaemon fails closed on getExecution error, wrong run, null parent, missing daemon proc, and cancelled:false', async () => {
    const homeDir = makeTempDir('eight76-f01-daemon-')
    const daemonCalls: string[] = []
    const makeDaemon = (
      processes: Array<{
        executionId: string
        managed: boolean
        phase: string
      }>,
      cancelResult: { cancelled: boolean } = { cancelled: true },
      nextEvent: unknown = { type: 'exited' }
    ) => {
      return (): DaemonClient =>
        ({
          call: async (method: string) => {
            daemonCalls.push(method)
            if (method === 'status') return { processes }
            if (method === 'cancel') return cancelResult
            if (method === 'events.next') return { event: nextEvent }
            throw new Error(`unexpected daemon method ${method}`)
          },
        }) as unknown as DaemonClient
    }

    // 1. getExecution error/rejection -> fails closed without calling daemon
    const { api: apiErr } = createFakeApi()
    apiErr.getExecution = async () => {
      throw new Error('network down')
    }
    const resErr = await cancelAndWaitChildOnDaemon(
      homeDir,
      apiErr,
      'imprun_1',
      'agex_child1',
      500,
      { createDaemonClient: makeDaemon([]) }
    )
    expect(resErr).toEqual({
      status: 'failed',
      detail: 'could not verify execution belongs to run',
    })
    expect(daemonCalls).toEqual([])

    // 2. Execution belongs to another Run -> not-owned without calling daemon
    const { api: apiWrongRun } = createFakeApi({
      executions: {
        agex_other_run: {
          id: 'agex_other_run',
          runId: 'imprun_other',
          parentExecutionId: 'agex_root_other',
          status: 'running',
        },
      },
    })
    const resWrongRun = await cancelAndWaitChildOnDaemon(
      homeDir,
      apiWrongRun,
      'imprun_1',
      'agex_other_run',
      500,
      { createDaemonClient: makeDaemon([]) }
    )
    expect(resWrongRun.status).toBe('not-owned')
    expect(daemonCalls).toEqual([])

    // 3. Execution with parentExecutionId === null -> not-owned without calling daemon
    const { api: apiRoot } = createFakeApi({
      executions: {
        agex_root: {
          id: 'agex_root',
          runId: 'imprun_1',
          parentExecutionId: null,
          status: 'running',
        },
      },
    })
    const resRoot = await cancelAndWaitChildOnDaemon(
      homeDir,
      apiRoot,
      'imprun_1',
      'agex_root',
      500,
      { createDaemonClient: makeDaemon([]) }
    )
    expect(resRoot.status).toBe('not-owned')
    expect(daemonCalls).toEqual([])

    // 4. Child not running on this machine's daemon (proc undefined) -> not-owned, NEVER calls cancel or misreports already-exited
    const { api: apiRemote } = createFakeApi()
    const resRemote = await cancelAndWaitChildOnDaemon(
      homeDir,
      apiRemote,
      'imprun_1',
      'agex_child1',
      500,
      { createDaemonClient: makeDaemon([]) }
    )
    expect(resRemote).toEqual({
      status: 'not-owned',
      detail: "not running under this machine's daemon; stop where it runs",
    })
    expect(daemonCalls).toEqual(['status'])

    // 5. Daemon proc running but cancel returns cancelled:false -> failed (not already-exited)
    daemonCalls.length = 0
    const resNotCancelled = await cancelAndWaitChildOnDaemon(
      homeDir,
      apiRemote,
      'imprun_1',
      'agex_child1',
      500,
      {
        createDaemonClient: makeDaemon(
          [{ executionId: 'agex_child1', managed: true, phase: 'running' }],
          { cancelled: false }
        ),
      }
    )
    expect(resNotCancelled.status).toBe('failed')
    expect(daemonCalls).toEqual(['status', 'cancel'])

    // 6. Managed running child cancelled and exits -> stopped
    daemonCalls.length = 0
    const resStopped = await cancelAndWaitChildOnDaemon(
      homeDir,
      apiRemote,
      'imprun_1',
      'agex_child1',
      500,
      {
        createDaemonClient: makeDaemon(
          [{ executionId: 'agex_child1', managed: true, phase: 'running' }],
          { cancelled: true }
        ),
      }
    )
    expect(resStopped).toEqual({ status: 'stopped' })
  })

  it('F02: excludes self execution and its ancestors from cancellation and remaining', async () => {
    const sandbox = makeTempDir('eight76-f02-self-')
    const { api, receiptUpserts } = createFakeApi({
      prState: 'open',
      openChildExecutionIds: ['agex_parent', 'agex_self', 'agex_sibling'],
      allExecutionIds: ['agex_root', 'agex_parent', 'agex_self', 'agex_sibling'],
      executions: {
        agex_self: {
          id: 'agex_self',
          runId: 'imprun_1',
          parentExecutionId: 'agex_parent',
          status: 'running',
        },
        agex_parent: {
          id: 'agex_parent',
          runId: 'imprun_1',
          parentExecutionId: 'agex_root',
          status: 'running',
        },
        agex_root: {
          id: 'agex_root',
          runId: 'imprun_1',
          parentExecutionId: null,
          status: 'running',
        },
        agex_sibling: {
          id: 'agex_sibling',
          runId: 'imprun_1',
          parentExecutionId: 'agex_root',
          status: 'running',
        },
      },
    })
    const cancelled: string[] = []
    const code = await runFinalizeCommand(['--run', 'imprun_1'], {
      api,
      cwd: sandbox,
      tmpRoot: path.join(sandbox, 'tmp'),
      selfExecutionId: 'agex_self',
      print: () => {},
      collectBranchCommits: () => [],
      cancelAndWaitChild: async (_runId, id) => {
        cancelled.push(id)
        return { status: 'stopped' }
      },
      listRunWorktrees: () => [],
    })

    expect(code).toBe(0)
    expect(cancelled).toEqual(['agex_sibling'])
    expect(receiptUpserts[0]!.remaining).not.toContain('execution:agex_self')
    expect(receiptUpserts[0]!.remaining).not.toContain('execution:agex_parent')
  })

  it('F09: records refused unregistered children in remaining', async () => {
    const sandbox = makeTempDir('eight76-f09-unreg-')
    const { api, receiptUpserts } = createFakeApi({
      prState: 'open',
      openChildExecutionIds: ['agex_rogue'],
      allExecutionIds: ['agex_root'],
    })
    const cancelAndWaitChild = vi.fn()
    const code = await runFinalizeCommand(['--run', 'imprun_1'], {
      api,
      cwd: sandbox,
      tmpRoot: path.join(sandbox, 'tmp'),
      selfExecutionId: 'agex_root',
      print: () => {},
      collectBranchCommits: () => [],
      cancelAndWaitChild,
      listRunWorktrees: () => [],
    })

    expect(code).toBe(1)
    expect(cancelAndWaitChild).not.toHaveBeenCalled()
    expect(receiptUpserts[0]!.remaining).toContain('execution:agex_rogue')
    expect(
      receiptUpserts[0]!.steps.find((s) => s.name === 'children')?.status
    ).toBe('failed')
  })

  it('F04: unlinks outside-pointing symlink without touching target, removes only launcher-prefixed run entries, preserves unrelated/longer-id/non-launcher files', async () => {
    const sandbox = makeTempDir('eight76-f04-temp-')
    const fakeTmp = path.join(sandbox, 'tmp')
    const outsideDir = path.join(sandbox, 'outside-secret')
    mkdirSync(fakeTmp, { recursive: true })
    mkdirSync(outsideDir, { recursive: true })
    writeFileSync(path.join(outsideDir, 'precious.txt'), 'do not delete\n')

    // Owned launcher symlink pointing outside tmpRoot -> link unlinked, target survives!
    const symlinkPath = path.join(fakeTmp, 'eight76-deploy-imprun_1-link01')
    symlinkSync(outsideDir, symlinkPath)
    // Owned launcher dir -> removed
    const ownedDir = mkdtempSync(
      path.join(fakeTmp, runScopedTempPrefix('deploy', { PROJECTS_RUN_ID: 'imprun_1' }))
    )
    // Non-launcher file containing runId -> survives!
    const nonLauncher = path.join(fakeTmp, 'notes-imprun_1.txt')
    writeFileSync(nonLauncher, 'user notes\n')
    // Unrelated run entry -> survives!
    const otherRun = path.join(fakeTmp, 'eight76-deploy-imprun_2-abc123')
    writeFileSync(otherRun, 'other\n')
    // Entry containing runId as substring of a longer id -> survives!
    const longerId = path.join(fakeTmp, 'eight76-deploy-imprun_10-abc123')
    writeFileSync(longerId, 'longer\n')

    const { api } = createFakeApi({
      prState: 'open',
      openChildExecutionIds: [],
      allExecutionIds: ['agex_root'],
    })

    const code = await runFinalizeCommand(['--run', 'imprun_1'], {
      api,
      cwd: sandbox,
      tmpRoot: fakeTmp,
      selfExecutionId: null,
      print: () => {},
      collectBranchCommits: () => [],
      listRunWorktrees: () => [],
    })

    expect(code).toBe(0)
    // Outside target and its contents survive completely untouched
    expect(existsSync(outsideDir)).toBe(true)
    expect(readFileSync(path.join(outsideDir, 'precious.txt'), 'utf8')).toBe(
      'do not delete\n'
    )
    // Symlink itself was unlinked
    expect(() => lstatSync(symlinkPath)).toThrow()
    // Owned launcher dir deleted
    expect(existsSync(ownedDir)).toBe(false)
    // Non-launcher, other-run, and longer-id files survive
    expect(existsSync(nonLauncher)).toBe(true)
    expect(existsSync(otherRun)).toBe(true)
    expect(existsSync(longerId)).toBe(true)
  })

  it('F05: keeps temp paths, worktrees, and plan folder on disk in remaining when children step times out', async () => {
    const sandbox = makeTempDir('eight76-f05-timeout-')
    const repo = path.join(sandbox, 'repo')
    const fakeTmp = path.join(sandbox, 'tmp')
    mkdirSync(path.join(repo, 'plans', 'demo'), { recursive: true })
    mkdirSync(fakeTmp, { recursive: true })
    writeFileSync(
      path.join(repo, 'plans', 'demo', 'plan.md'),
      '# Demo\n\nRun: imprun_1\n'
    )
    const tempFile = path.join(fakeTmp, 'eight76-deploy-imprun_1-abc123')
    writeFileSync(tempFile, 'in use by child\n')

    const { api, receiptUpserts } = createFakeApi({
      prState: 'merged',
      openChildExecutionIds: ['agex_child1'],
      allExecutionIds: ['agex_root', 'agex_child1'],
    })
    const removeWorktree = vi.fn()
    const code = await runFinalizeCommand(['--run', 'imprun_1'], {
      api,
      cwd: repo,
      tmpRoot: fakeTmp,
      selfExecutionId: 'agex_root',
      print: () => {},
      collectBranchCommits: () => [],
      cancelAndWaitChild: async () => ({
        status: 'timed-out',
        detail: 'child did not exit within 15000ms',
      }),
      listRunWorktrees: () => [
        {
          path: '/worktrees/clean-wt',
          repo,
          runId: 'imprun_1',
          classification: 'removable',
          origin: 'daemon',
        },
      ],
      removeWorktree,
    })

    expect(code).toBe(1)
    expect(existsSync(tempFile)).toBe(true)
    expect(existsSync(path.join(repo, 'plans', 'demo'))).toBe(true)
    expect(removeWorktree).not.toHaveBeenCalled()
    expect(receiptUpserts).toHaveLength(1)
    expect(receiptUpserts[0]!.remaining).toEqual(
      expect.arrayContaining([
        'execution:agex_child1',
        '/worktrees/clean-wt',
        tempFile,
        'plans/demo',
      ])
    )
    expect(receiptUpserts[0]!.steps.find((s) => s.name === 'temp')).toEqual({
      name: 'temp',
      status: 'skipped',
      detail: 'Kept: child executions still running.',
    })
    expect(
      receiptUpserts[0]!.steps.find((s) => s.name === 'worktrees')
    ).toEqual({
      name: 'worktrees',
      status: 'skipped',
      detail: 'Kept: child executions still running.',
    })
  })

  it('F06: catches thrown errors from destructive calls and still posts the cleanup receipt', async () => {
    const sandbox = makeTempDir('eight76-f06-throw-')
    const repo = path.join(sandbox, 'repo')
    mkdirSync(path.join(repo, 'plans', 'demo'), { recursive: true })
    writeFileSync(
      path.join(repo, 'plans', 'demo', 'plan.md'),
      '# Demo\n\nRun: imprun_1\n'
    )

    const { api, receiptUpserts } = createFakeApi({
      prState: 'merged',
      openChildExecutionIds: [],
      allExecutionIds: ['agex_root'],
    })

    const code = await runFinalizeCommand(['--run', 'imprun_1'], {
      api,
      cwd: repo,
      tmpRoot: path.join(sandbox, 'empty-tmp'),
      selfExecutionId: null,
      print: () => {},
      collectBranchCommits: () => [],
      listRunWorktrees: () => [
        {
          path: '/worktrees/throwing-wt',
          repo,
          runId: 'imprun_1',
          classification: 'removable',
          origin: 'daemon',
        },
      ],
      removeWorktree: async () => {
        throw new Error('EBUSY: worktree busy')
      },
      removePlanFolder: async () => {
        throw new Error('EACCES: cannot delete plan folder')
      },
    })

    expect(code).toBe(1)
    expect(receiptUpserts).toHaveLength(1)
    expect(receiptUpserts[0]!.remaining).toEqual(
      expect.arrayContaining(['/worktrees/throwing-wt', 'plans/demo'])
    )
    const wtStep = receiptUpserts[0]!.steps.find((s) => s.name === 'worktrees')
    expect(wtStep?.status).toBe('failed')
    expect(wtStep?.detail).toContain('EBUSY: worktree busy')
    const pfStep = receiptUpserts[0]!.steps.find(
      (s) => s.name === 'plan-folder'
    )
    expect(pfStep?.status).toBe('failed')
    expect(pfStep?.detail).toContain('EACCES: cannot delete plan folder')
  })

  it('F06: resolves repoRoot via git rev-parse --show-toplevel when invoked from a subdirectory', async () => {
    const sandbox = makeTempDir('eight76-f06-subdir-')
    const repo = path.join(sandbox, 'repo')
    const subdir = path.join(repo, 'packages', 'sub')
    mkdirSync(path.join(repo, 'plans', 'sub-demo'), { recursive: true })
    mkdirSync(subdir, { recursive: true })
    git(repo, 'init', '-b', 'main')
    git(repo, 'config', 'user.email', 'test@876.test')
    git(repo, 'config', 'user.name', 'Test')
    writeFileSync(
      path.join(repo, 'plans', 'sub-demo', 'plan.md'),
      '# Sub Demo\n\nRun: imprun_1\n'
    )
    git(repo, 'add', '.')
    git(repo, 'commit', '-m', 'init')

    const { api, finalizeCalls } = createFakeApi({
      prState: 'merged',
      openChildExecutionIds: [],
      allExecutionIds: ['agex_root'],
    })

    const code = await runFinalizeCommand(['--run', 'imprun_1'], {
      api,
      cwd: subdir,
      tmpRoot: path.join(sandbox, 'empty-tmp'),
      selfExecutionId: null,
      print: () => {},
      collectBranchCommits: () => [],
      listRunWorktrees: () => [],
    })

    expect(code).toBe(0)
    expect(finalizeCalls[0]!.input.planFolder).toBe('plans/sub-demo')
    expect(existsSync(path.join(repo, 'plans', 'sub-demo'))).toBe(false)
  })
})

describe('fix pass 2 regressions (F02, F05, F07, N01, N02, N03, N05)', () => {
  it('F02/N03: refuses children step and skips worktrees, temp, and plan-folder when PROJECTS_EXECUTION_ID is unset', async () => {
    const sandbox = makeTempDir('eight76-f02-unset-')
    const repo = path.join(sandbox, 'repo')
    const fakeTmp = path.join(sandbox, 'tmp')
    mkdirSync(path.join(repo, 'plans', 'demo'), { recursive: true })
    mkdirSync(fakeTmp, { recursive: true })
    writeFileSync(
      path.join(repo, 'plans', 'demo', 'plan.md'),
      '# Demo\n\nRun: imprun_1\n'
    )
    const tempDir = mkdtempSync(
      path.join(
        fakeTmp,
        runScopedTempPrefix('deploy', { PROJECTS_RUN_ID: 'imprun_1' })
      )
    )

    const prevEnv = process.env.PROJECTS_EXECUTION_ID
    delete process.env.PROJECTS_EXECUTION_ID
    try {
      const { api, receiptUpserts } = createFakeApi({
        prState: 'merged',
        openChildExecutionIds: ['agex_child1'],
        allExecutionIds: ['agex_root', 'agex_child1'],
      })
      const cancelAndWaitChild = vi.fn()
      const removeWorktree = vi.fn()

      const code = await runFinalizeCommand(['--run', 'imprun_1'], {
        api,
        cwd: repo,
        tmpRoot: fakeTmp,
        print: () => {},
        collectBranchCommits: () => [],
        cancelAndWaitChild,
        listRunWorktrees: () => [
          {
            path: '/worktrees/clean-wt',
            repo,
            runId: 'imprun_1',
            classification: 'removable',
            origin: 'daemon',
          },
        ],
        removeWorktree,
      })

      expect(code).toBe(1)
      expect(cancelAndWaitChild).not.toHaveBeenCalled()
      expect(removeWorktree).not.toHaveBeenCalled()
      expect(existsSync(tempDir)).toBe(true)
      expect(existsSync(path.join(repo, 'plans', 'demo'))).toBe(true)
      expect(
        receiptUpserts[0]!.steps.find((s) => s.name === 'children')
      ).toMatchObject({
        status: 'failed',
        detail: expect.stringContaining('PROJECTS_EXECUTION_ID is unset'),
      })
      expect(
        receiptUpserts[0]!.steps.find((s) => s.name === 'worktrees')
      ).toEqual({
        name: 'worktrees',
        status: 'skipped',
        detail: 'Kept: child executions still running.',
      })
      expect(receiptUpserts[0]!.steps.find((s) => s.name === 'temp')).toEqual({
        name: 'temp',
        status: 'skipped',
        detail: 'Kept: child executions still running.',
      })
      expect(
        receiptUpserts[0]!.steps.find((s) => s.name === 'plan-folder')
      ).toEqual({
        name: 'plan-folder',
        status: 'skipped',
        detail: 'Kept: child executions still running.',
      })
      expect(receiptUpserts[0]!.remaining).toEqual(
        expect.arrayContaining([
          'execution:agex_child1',
          '/worktrees/clean-wt',
          tempDir,
          'plans/demo',
        ])
      )
    } finally {
      if (prevEnv !== undefined) {
        process.env.PROJECTS_EXECUTION_ID = prevEnv
      }
    }
  })

  it('N03: fails closed with "could not resolve own ancestry" when getExecution rejects for self or an ancestor', async () => {
    const sandbox = makeTempDir('eight76-n03-ancestry-')
    const repo = path.join(sandbox, 'repo')
    const fakeTmp = path.join(sandbox, 'tmp')
    mkdirSync(path.join(repo, 'plans', 'demo'), { recursive: true })
    mkdirSync(fakeTmp, { recursive: true })
    writeFileSync(
      path.join(repo, 'plans', 'demo', 'plan.md'),
      '# Demo\n\nRun: imprun_1\n'
    )
    const tempDir = mkdtempSync(
      path.join(
        fakeTmp,
        runScopedTempPrefix('pack', { PROJECTS_RUN_ID: 'imprun_1' })
      )
    )

    // Case 1: getExecution rejects for the self id
    const { api: apiSelfReject, receiptUpserts: upserts1 } = createFakeApi({
      prState: 'merged',
      openChildExecutionIds: ['agex_parent', 'agex_self', 'agex_sibling'],
      allExecutionIds: ['agex_root', 'agex_parent', 'agex_self', 'agex_sibling'],
    })
    apiSelfReject.getExecution = async (_org, id) => {
      if (id === 'agex_self') throw new Error('API timeout')
      return {
        data: {
          id,
          runId: 'imprun_1',
          parentExecutionId: null,
          status: 'running',
        },
        error: null,
      }
    }
    const cancel1 = vi.fn()
    const removeWt1 = vi.fn()

    const code1 = await runFinalizeCommand(['--run', 'imprun_1'], {
      api: apiSelfReject,
      cwd: repo,
      tmpRoot: fakeTmp,
      selfExecutionId: 'agex_self',
      print: () => {},
      collectBranchCommits: () => [],
      cancelAndWaitChild: cancel1,
      listRunWorktrees: () => [
        {
          path: '/worktrees/wt-1',
          repo,
          runId: 'imprun_1',
          classification: 'removable',
          origin: 'daemon',
        },
      ],
      removeWorktree: removeWt1,
    })

    expect(code1).toBe(1)
    expect(cancel1).not.toHaveBeenCalled()
    expect(removeWt1).not.toHaveBeenCalled()
    expect(existsSync(tempDir)).toBe(true)
    expect(existsSync(path.join(repo, 'plans', 'demo'))).toBe(true)
    expect(upserts1[0]!.steps.find((s) => s.name === 'children')).toEqual({
      name: 'children',
      status: 'failed',
      detail: 'could not resolve own ancestry',
    })
    expect(upserts1[0]!.remaining).toEqual(
      expect.arrayContaining([
        'execution:agex_parent',
        'execution:agex_sibling',
        '/worktrees/wt-1',
        tempDir,
        'plans/demo',
      ])
    )
    expect(upserts1[0]!.remaining).not.toContain('execution:agex_self')

    // Case 2: self succeeds, but parent lookup fails mid-walk so grandparent could be missed
    const { api: apiAncestorFail, receiptUpserts: upserts2 } = createFakeApi({
      prState: 'merged',
      openChildExecutionIds: ['agex_grandparent', 'agex_parent', 'agex_self'],
      allExecutionIds: [
        'agex_root',
        'agex_grandparent',
        'agex_parent',
        'agex_self',
      ],
    })
    apiAncestorFail.getExecution = async (_org, id) => {
      if (id === 'agex_self') {
        return {
          data: {
            id: 'agex_self',
            runId: 'imprun_1',
            parentExecutionId: 'agex_parent',
            status: 'running',
          },
          error: null,
        }
      }
      return {
        data: null,
        error: {
          type: 'api_error',
          code: 'internal',
          message: 'lookup failed',
          httpStatus: 500,
        },
      }
    }
    const cancel2 = vi.fn()

    const code2 = await runFinalizeCommand(['--run', 'imprun_1'], {
      api: apiAncestorFail,
      cwd: repo,
      tmpRoot: fakeTmp,
      selfExecutionId: 'agex_self',
      print: () => {},
      collectBranchCommits: () => [],
      cancelAndWaitChild: cancel2,
      listRunWorktrees: () => [],
    })

    expect(code2).toBe(1)
    expect(cancel2).not.toHaveBeenCalled()
    expect(existsSync(tempDir)).toBe(true)
    expect(existsSync(path.join(repo, 'plans', 'demo'))).toBe(true)
    expect(upserts2[0]!.steps.find((s) => s.name === 'children')).toEqual({
      name: 'children',
      status: 'failed',
      detail: 'could not resolve own ancestry',
    })
    expect(upserts2[0]!.remaining).toEqual(
      expect.arrayContaining(['execution:agex_grandparent', tempDir, 'plans/demo'])
    )
  })

  it('F05/N01: skips worktrees, temp, and plan-folder and records them in remaining when any child is not-owned, external, or unknown', async () => {
    const sandbox = makeTempDir('eight76-n01-unsettled-')
    const repo = path.join(sandbox, 'repo')
    const fakeTmp = path.join(sandbox, 'tmp')
    mkdirSync(path.join(repo, 'plans', 'demo'), { recursive: true })
    mkdirSync(fakeTmp, { recursive: true })
    writeFileSync(
      path.join(repo, 'plans', 'demo', 'plan.md'),
      '# Demo\n\nRun: imprun_1\n'
    )
    const tempDir = mkdtempSync(
      path.join(
        fakeTmp,
        runScopedTempPrefix('deploy', { PROJECTS_RUN_ID: 'imprun_1' })
      )
    )

    // 1. cancelAndWaitChild returns 'not-owned'
    const { api: apiNotOwned, receiptUpserts: upsertsNotOwned } = createFakeApi({
      prState: 'merged',
      openChildExecutionIds: ['agex_child1'],
      allExecutionIds: ['agex_root', 'agex_child1'],
    })
    const removeWt1 = vi.fn()
    await runFinalizeCommand(['--run', 'imprun_1'], {
      api: apiNotOwned,
      cwd: repo,
      tmpRoot: fakeTmp,
      selfExecutionId: 'agex_root',
      print: () => {},
      collectBranchCommits: () => [],
      cancelAndWaitChild: async () => ({
        status: 'not-owned',
        detail: "not running under this machine's daemon; stop where it runs",
      }),
      listRunWorktrees: () => [
        {
          path: '/worktrees/wt-not-owned',
          repo,
          runId: 'imprun_1',
          classification: 'removable',
          origin: 'daemon',
        },
      ],
      removeWorktree: removeWt1,
    })

    expect(removeWt1).not.toHaveBeenCalled()
    expect(existsSync(tempDir)).toBe(true)
    expect(existsSync(path.join(repo, 'plans', 'demo'))).toBe(true)
    expect(
      upsertsNotOwned[0]!.steps.find((s) => s.name === 'worktrees')
    ).toEqual({
      name: 'worktrees',
      status: 'skipped',
      detail: 'Kept: child executions still running.',
    })
    expect(upsertsNotOwned[0]!.steps.find((s) => s.name === 'temp')).toEqual({
      name: 'temp',
      status: 'skipped',
      detail: 'Kept: child executions still running.',
    })
    expect(
      upsertsNotOwned[0]!.steps.find((s) => s.name === 'plan-folder')
    ).toEqual({
      name: 'plan-folder',
      status: 'skipped',
      detail: 'Kept: child executions still running.',
    })
    expect(upsertsNotOwned[0]!.remaining).toEqual(
      expect.arrayContaining([
        'execution:agex_child1',
        '/worktrees/wt-not-owned',
        tempDir,
        'plans/demo',
      ])
    )

    // 2. Externally launched child in nonOwnedOpenChildExecutionIds (with no managed open children)
    const { api: apiExternal, receiptUpserts: upsertsExternal } = createFakeApi({
      prState: 'merged',
      openChildExecutionIds: [],
      nonOwnedOpenChildExecutionIds: ['agex_ext'],
      allExecutionIds: ['agex_root', 'agex_ext'],
    })
    const removeWt2 = vi.fn()
    await runFinalizeCommand(['--run', 'imprun_1'], {
      api: apiExternal,
      cwd: repo,
      tmpRoot: fakeTmp,
      selfExecutionId: 'agex_root',
      print: () => {},
      collectBranchCommits: () => [],
      listRunWorktrees: () => [
        {
          path: '/worktrees/wt-ext',
          repo,
          runId: 'imprun_1',
          classification: 'removable',
          origin: 'daemon',
        },
      ],
      removeWorktree: removeWt2,
    })

    expect(removeWt2).not.toHaveBeenCalled()
    expect(existsSync(tempDir)).toBe(true)
    expect(existsSync(path.join(repo, 'plans', 'demo'))).toBe(true)
    expect(upsertsExternal[0]!.steps.find((s) => s.name === 'temp')).toEqual({
      name: 'temp',
      status: 'skipped',
      detail: 'Kept: child executions still running.',
    })
    expect(upsertsExternal[0]!.remaining).toEqual(
      expect.arrayContaining([
        'execution:agex_ext',
        '/worktrees/wt-ext',
        tempDir,
        'plans/demo',
      ])
    )

    // 3. Unknown outcome status fails closed
    const { api: apiUnknown, receiptUpserts: upsertsUnknown } = createFakeApi({
      prState: 'merged',
      openChildExecutionIds: ['agex_child1'],
      allExecutionIds: ['agex_root', 'agex_child1'],
    })
    const removeWt3 = vi.fn()
    const codeUnknown = await runFinalizeCommand(['--run', 'imprun_1'], {
      api: apiUnknown,
      cwd: repo,
      tmpRoot: fakeTmp,
      selfExecutionId: 'agex_root',
      print: () => {},
      collectBranchCommits: () => [],
      cancelAndWaitChild: async () =>
        ({
          status: 'unknown',
          detail: 'unexpected daemon state',
        }) as unknown as RunFinalizeChildCancelResult,
      listRunWorktrees: () => [
        {
          path: '/worktrees/wt-unknown',
          repo,
          runId: 'imprun_1',
          classification: 'removable',
          origin: 'daemon',
        },
      ],
      removeWorktree: removeWt3,
    })

    expect(codeUnknown).toBe(1)
    expect(removeWt3).not.toHaveBeenCalled()
    expect(existsSync(tempDir)).toBe(true)
    expect(existsSync(path.join(repo, 'plans', 'demo'))).toBe(true)
    expect(
      upsertsUnknown[0]!.steps.find((s) => s.name === 'children')?.status
    ).toBe('failed')
    expect(upsertsUnknown[0]!.remaining).toEqual(
      expect.arrayContaining([
        'execution:agex_child1',
        '/worktrees/wt-unknown',
        tempDir,
        'plans/demo',
      ])
    )
  })

  it('F07/N02: removes only daemon-origin worktrees registered to this Run; keeps clean pushed user, Claude Code, and T3 worktrees in remaining', async () => {
    const sandbox = makeTempDir('eight76-n02-origin-')
    const homeDir = path.join(sandbox, 'home')
    const remote = path.join(sandbox, 'origin.git')
    const repo = path.join(sandbox, 'repo')
    mkdirSync(homeDir, { recursive: true })
    mkdirSync(remote, { recursive: true })
    mkdirSync(repo, { recursive: true })

    git(remote, 'init', '--bare', '-b', 'main')
    git(repo, 'init', '-b', 'main')
    git(repo, 'config', 'user.email', 'test@876.test')
    git(repo, 'config', 'user.name', 'Test')
    writeFileSync(path.join(repo, 'README.md'), 'init\n')
    git(repo, 'add', '.')
    git(repo, 'commit', '-m', 'init')
    git(repo, 'remote', 'add', 'origin', remote)
    git(repo, 'push', '-u', 'origin', 'main')

    const makePushedWorktree = (wtPath: string, branch: string) => {
      mkdirSync(path.dirname(wtPath), { recursive: true })
      git(repo, 'worktree', 'add', '-b', branch, wtPath)
      writeFileSync(path.join(wtPath, `${branch}.txt`), `${branch}\n`)
      git(wtPath, 'add', '.')
      git(wtPath, 'commit', '-m', branch)
      git(wtPath, 'push', '-u', 'origin', branch)
    }

    const wtDaemon = path.join(sandbox, 'wt-daemon')
    const wtUser = path.join(sandbox, 'wt-user-own')
    const wtClaude = path.join(repo, '.claude', 'worktrees', 'agent-1')
    const wtT3 = path.join(homeDir, '.t3', 'worktrees', 'proj', 'wt-1')
    makePushedWorktree(wtDaemon, 'feat-daemon')
    makePushedWorktree(wtUser, 'feat-user')
    makePushedWorktree(wtClaude, 'feat-claude')
    makePushedWorktree(wtT3, 'feat-t3')

    const daemonDir = path.join(homeDir, '.876', 'daemon')
    mkdirSync(daemonDir, { recursive: true })
    const makeEntry = (
      id: string,
      executionId: string,
      cwd: string,
      managed: boolean
    ) => ({
      id,
      managed,
      phase: 'finalized',
      pid: null,
      startTime: null,
      executionId,
      parentExecutionId: null,
      briefId: null,
      nativeRef: null,
      cwd,
      registeredAt: 1,
      spawnedAt: managed ? 1 : null,
      baseline: null,
      launch: managed
        ? {
            runId: 'imprun_1',
            command: ['node'],
            maxRuntimeMs: null,
            after: [],
            minMemoryMb: 0,
            profile: null,
            harness: null,
            model: null,
            account: null,
            reportPath: null,
          }
        : null,
      deadlineAt: null,
      startupUnconfirmed: false,
      sharedTree: false,
      exit: { at: 2, code: 0, known: true, signal: null, cause: 'exit', detail: null },
      recoveryReportId: null,
      reportReadyAt: null,
      runtimeStatus: 'exited',
      endReason: null,
      reportId: null,
      seq: 1,
      finalizedAt: 2,
    })

    writeFileSync(
      path.join(daemonDir, 'state.json'),
      JSON.stringify({
        eventSeq: 4,
        entries: {
          e_daemon: makeEntry('e_daemon', 'agex_d', wtDaemon, true),
          e_user: makeEntry('e_user', 'agex_u', wtUser, false),
          e_claude: makeEntry('e_claude', 'agex_c', wtClaude, false),
          e_t3: makeEntry('e_t3', 'agex_t', wtT3, false),
        },
      })
    )
    writeFileSync(
      path.join(daemonDir, 'owned-worktrees.json'),
      JSON.stringify([{ path: wtDaemon, repo, branch: 'feat-daemon' }])
    )

    const execIds = ['agex_d', 'agex_u', 'agex_c', 'agex_t']
    const discovered = await listRunWorktreesFromHost(
      homeDir,
      'imprun_1',
      execIds,
      { readProc: async () => new Map() }
    )

    expect(discovered.find((w) => w.path === wtDaemon)).toMatchObject({
      classification: 'removable',
      origin: 'daemon',
    })
    expect(discovered.find((w) => w.path === wtUser)).toMatchObject({
      classification: 'removable',
      origin: 'other',
    })
    expect(discovered.find((w) => w.path === wtClaude)).toMatchObject({
      classification: 'removable',
      origin: 'claude-code',
    })
    expect(discovered.find((w) => w.path === wtT3)).toMatchObject({
      classification: 'removable',
      origin: 't3',
    })

    const { api, receiptUpserts } = createFakeApi({
      prState: 'open',
      openChildExecutionIds: [],
      allExecutionIds: execIds,
    })
    const code = await runFinalizeCommand(['--run', 'imprun_1'], {
      api,
      cwd: repo,
      homeDir,
      tmpRoot: path.join(sandbox, 'empty-tmp'),
      print: () => {},
      collectBranchCommits: () => [],
      listRunWorktrees: (rId, ids) =>
        listRunWorktreesFromHost(homeDir, rId, ids, {
          readProc: async () => new Map(),
        }),
      removeWorktree: (wt) => removeWorktreeSafely(wt),
    })

    expect(code).toBe(0)
    expect(existsSync(wtDaemon)).toBe(false)
    expect(existsSync(wtUser)).toBe(true)
    expect(existsSync(wtClaude)).toBe(true)
    expect(existsSync(wtT3)).toBe(true)
    expect(receiptUpserts[0]!.remaining?.sort()).toEqual(
      [wtClaude, wtT3, wtUser].sort()
    )
  })

  it('N05: matches exact run-scoped temp names created by real CLI launchers and rewords empty-temp step detail', async () => {
    const sandbox = makeTempDir('eight76-n05-temp-')
    const repo = path.join(sandbox, 'repo')
    const fakeTmp = path.join(sandbox, 'tmp')
    mkdirSync(path.join(repo, '.changeset'), { recursive: true })
    mkdirSync(fakeTmp, { recursive: true })
    writeFileSync(
      path.join(repo, '.changeset', 'demo.md'),
      '---\n"@876/a": patch\n---\n\nDemo change\n'
    )

    // Verify real isolateChangesetsForPackages launcher creates a matching run-named temp dir
    const isolation = isolateChangesetsForPackages(
      repo,
      new Set(['@876/a']),
      { PROJECTS_RUN_ID: 'imprun_1' }
    )
    try {
      expect(path.basename(isolation.tempDir)).toMatch(
        /^eight76-changesets-imprun_1-.+/
      )
      expect(
        isOwnedRunTempPath(isolation.tempDir, 'imprun_1', [], tmpdir())
      ).toBe(true)
    } finally {
      isolation.restore(true)
    }

    // Create exact launcher-named temp directories for all 4 real CLI temp kinds
    const runEnv = { PROJECTS_RUN_ID: 'imprun_1' }
    const childEnv = { PROJECTS_EXECUTION_ID: 'agex_child1' }
    const deployDir = mkdtempSync(
      path.join(fakeTmp, runScopedTempPrefix('deploy', runEnv))
    )
    const prepareAtDir = mkdtempSync(
      path.join(fakeTmp, runScopedTempPrefix('prepare-at', runEnv))
    )
    const packDir = mkdtempSync(
      path.join(fakeTmp, runScopedTempPrefix('pack', runEnv))
    )
    const changesetsDir = mkdtempSync(
      path.join(fakeTmp, runScopedTempPrefix('changesets', runEnv))
    )
    const childDeployDir = mkdtempSync(
      path.join(fakeTmp, runScopedTempPrefix('deploy', childEnv))
    )

    // Non-matching entries that MUST survive:
    const unscopedDeployDir = mkdtempSync(
      path.join(fakeTmp, runScopedTempPrefix('deploy', {}))
    )
    const otherRunDir = mkdtempSync(
      path.join(
        fakeTmp,
        runScopedTempPrefix('deploy', { PROJECTS_RUN_ID: 'imprun_2' })
      )
    )
    const prefixCollisionDir = mkdtempSync(
      path.join(
        fakeTmp,
        runScopedTempPrefix('deploy', { PROJECTS_RUN_ID: 'imprun_10' })
      )
    )
    const fakeLauncherFile = path.join(fakeTmp, 'eight76-imprun_1-env.sh')
    writeFileSync(fakeLauncherFile, 'not a real launcher prefix\n')

    const { api } = createFakeApi({
      prState: 'open',
      openChildExecutionIds: [],
      allExecutionIds: ['agex_root', 'agex_child1'],
    })

    const code1 = await runFinalizeCommand(['--run', 'imprun_1'], {
      api,
      cwd: repo,
      tmpRoot: fakeTmp,
      selfExecutionId: 'agex_root',
      print: () => {},
      collectBranchCommits: () => [],
      listRunWorktrees: () => [],
    })

    expect(code1).toBe(0)
    expect(existsSync(deployDir)).toBe(false)
    expect(existsSync(prepareAtDir)).toBe(false)
    expect(existsSync(packDir)).toBe(false)
    expect(existsSync(changesetsDir)).toBe(false)
    expect(existsSync(childDeployDir)).toBe(false)
    // Unscoped, other-run, prefix-collision, and non-launcher entries stay untouched!
    expect(existsSync(unscopedDeployDir)).toBe(true)
    expect(existsSync(otherRunDir)).toBe(true)
    expect(existsSync(prefixCollisionDir)).toBe(true)
    expect(existsSync(fakeLauncherFile)).toBe(true)

    // Re-running with no matching entries prints the run-named detail
    const { api: api2, receiptUpserts: upserts2 } = createFakeApi({
      prState: 'open',
      openChildExecutionIds: [],
      allExecutionIds: ['agex_root', 'agex_child1'],
    })
    const code2 = await runFinalizeCommand(['--run', 'imprun_1'], {
      api: api2,
      cwd: repo,
      tmpRoot: fakeTmp,
      selfExecutionId: 'agex_root',
      print: () => {},
      collectBranchCommits: () => [],
      listRunWorktrees: () => [],
    })
    expect(code2).toBe(0)
    expect(upserts2[0]!.steps.find((s) => s.name === 'temp')).toEqual({
      name: 'temp',
      status: 'done',
      detail:
        'No run-named temp entries found (cleanup applies only to run-named launcher entries).',
    })
  })
})

describe('fix pass 3 regression (V01)', () => {
  it('V01: keeps clean pushed non-daemon worktrees in remaining even when a managed entry ran with cwd inside them', async () => {
    const sandbox = makeTempDir('eight76-v01-managed-cwd-')
    const homeDir = path.join(sandbox, 'home')
    const remote = path.join(sandbox, 'origin.git')
    const repo = path.join(sandbox, 'repo')
    mkdirSync(homeDir, { recursive: true })
    mkdirSync(remote, { recursive: true })
    mkdirSync(repo, { recursive: true })

    git(remote, 'init', '--bare', '-b', 'main')
    git(repo, 'init', '-b', 'main')
    git(repo, 'config', 'user.email', 'test@876.test')
    git(repo, 'config', 'user.name', 'Test')
    writeFileSync(path.join(repo, 'README.md'), 'init\n')
    git(repo, 'add', '.')
    git(repo, 'commit', '-m', 'init')
    git(repo, 'remote', 'add', 'origin', remote)
    git(repo, 'push', '-u', 'origin', 'main')

    const makePushedWorktree = (wtPath: string, branch: string) => {
      mkdirSync(path.dirname(wtPath), { recursive: true })
      git(repo, 'worktree', 'add', '-b', branch, wtPath)
      writeFileSync(path.join(wtPath, `${branch}.txt`), `${branch}\n`)
      git(wtPath, 'add', '.')
      git(wtPath, 'commit', '-m', branch)
      git(wtPath, 'push', '-u', 'origin', branch)
    }

    const wtManagedOther = path.join(sandbox, 'wt-managed-other')
    const wtManagedClaude = path.join(
      repo,
      '.claude',
      'worktrees',
      'agent-managed'
    )
    const wtManagedT3 = path.join(
      homeDir,
      '.t3',
      'worktrees',
      'proj',
      'wt-managed'
    )
    const wtDaemonOwned = path.join(sandbox, 'wt-daemon-owned')
    makePushedWorktree(wtManagedOther, 'feat-managed-other')
    makePushedWorktree(wtManagedClaude, 'feat-managed-claude')
    makePushedWorktree(wtManagedT3, 'feat-managed-t3')
    makePushedWorktree(wtDaemonOwned, 'feat-daemon-owned')

    const daemonDir = path.join(homeDir, '.876', 'daemon')
    mkdirSync(daemonDir, { recursive: true })
    const makeManagedEntry = (id: string, executionId: string, cwd: string) => ({
      id,
      managed: true,
      phase: 'finalized',
      pid: null,
      startTime: null,
      executionId,
      parentExecutionId: null,
      briefId: null,
      nativeRef: null,
      cwd,
      registeredAt: 1,
      spawnedAt: 1,
      baseline: null,
      launch: {
        runId: 'imprun_1',
        command: ['node'],
        maxRuntimeMs: null,
        after: [],
        minMemoryMb: 0,
        profile: null,
        harness: null,
        model: null,
        account: null,
        reportPath: null,
      },
      deadlineAt: null,
      startupUnconfirmed: false,
      sharedTree: false,
      exit: {
        at: 2,
        code: 0,
        known: true,
        signal: null,
        cause: 'exit',
        detail: null,
      },
      recoveryReportId: null,
      reportReadyAt: null,
      runtimeStatus: 'exited',
      endReason: null,
      reportId: null,
      seq: 1,
      finalizedAt: 2,
    })

    // All four entries are managed: true, running with cwd inside each worktree.
    writeFileSync(
      path.join(daemonDir, 'state.json'),
      JSON.stringify({
        eventSeq: 4,
        entries: {
          e_other: makeManagedEntry('e_other', 'agex_mo', wtManagedOther),
          e_claude: makeManagedEntry('e_claude', 'agex_mc', wtManagedClaude),
          e_t3: makeManagedEntry('e_t3', 'agex_mt', wtManagedT3),
          e_daemon: makeManagedEntry('e_daemon', 'agex_md', wtDaemonOwned),
        },
      })
    )

    const execIds = ['agex_mo', 'agex_mc', 'agex_mt', 'agex_md']

    // 1. Without owned-worktrees.json, none of the managed cwds are treated as daemon-owned.
    const discoveredWithoutFile = await listRunWorktreesFromHost(
      homeDir,
      'imprun_1',
      execIds,
      { readProc: async () => new Map() }
    )
    expect(
      discoveredWithoutFile.find((w) => w.path === wtManagedOther)
    ).toMatchObject({
      classification: 'removable',
      origin: 'other',
    })
    expect(
      discoveredWithoutFile.find((w) => w.path === wtManagedClaude)
    ).toMatchObject({
      classification: 'removable',
      origin: 'claude-code',
    })
    expect(
      discoveredWithoutFile.find((w) => w.path === wtManagedT3)
    ).toMatchObject({
      classification: 'removable',
      origin: 't3',
    })
    expect(
      discoveredWithoutFile.find((w) => w.path === wtDaemonOwned)
    ).toMatchObject({
      classification: 'removable',
      origin: 'other',
    })

    const { api: api1, receiptUpserts: upserts1 } = createFakeApi({
      prState: 'open',
      openChildExecutionIds: [],
      allExecutionIds: execIds,
    })
    const code1 = await runFinalizeCommand(['--run', 'imprun_1'], {
      api: api1,
      cwd: repo,
      homeDir,
      tmpRoot: path.join(sandbox, 'empty-tmp'),
      print: () => {},
      collectBranchCommits: () => [],
      listRunWorktrees: (rId, ids) =>
        listRunWorktreesFromHost(homeDir, rId, ids, {
          readProc: async () => new Map(),
        }),
      removeWorktree: (wt) => removeWorktreeSafely(wt),
    })

    expect(code1).toBe(0)
    expect(existsSync(wtManagedOther)).toBe(true)
    expect(existsSync(wtManagedClaude)).toBe(true)
    expect(existsSync(wtManagedT3)).toBe(true)
    expect(existsSync(wtDaemonOwned)).toBe(true)
    expect(
      upserts1[0]!.steps.find((s) => s.name === 'worktrees')?.status
    ).toBe('skipped')
    expect(upserts1[0]!.remaining?.sort()).toEqual(
      [wtDaemonOwned, wtManagedClaude, wtManagedOther, wtManagedT3].sort()
    )

    // 2. With owned-worktrees.json recording only wtDaemonOwned, only wtDaemonOwned is removed;
    //    managed entries in other, Claude Code, and T3 worktrees stay and remain listed.
    writeFileSync(
      path.join(daemonDir, 'owned-worktrees.json'),
      JSON.stringify([
        { path: wtDaemonOwned, repo, branch: 'feat-daemon-owned' },
      ])
    )

    const { api: api2, receiptUpserts: upserts2 } = createFakeApi({
      prState: 'open',
      openChildExecutionIds: [],
      allExecutionIds: execIds,
    })
    const code2 = await runFinalizeCommand(['--run', 'imprun_1'], {
      api: api2,
      cwd: repo,
      homeDir,
      tmpRoot: path.join(sandbox, 'empty-tmp'),
      print: () => {},
      collectBranchCommits: () => [],
      listRunWorktrees: (rId, ids) =>
        listRunWorktreesFromHost(homeDir, rId, ids, {
          readProc: async () => new Map(),
        }),
      removeWorktree: (wt) => removeWorktreeSafely(wt),
    })

    expect(code2).toBe(0)
    expect(existsSync(wtDaemonOwned)).toBe(false)
    expect(existsSync(wtManagedOther)).toBe(true)
    expect(existsSync(wtManagedClaude)).toBe(true)
    expect(existsSync(wtManagedT3)).toBe(true)
    expect(upserts2[0]!.remaining?.sort()).toEqual(
      [wtManagedClaude, wtManagedOther, wtManagedT3].sort()
    )
  })
})

describe('non-completed Run blocker', () => {
  it('refuses receipt write and plan-folder removal even with --remove-plan-folder when server reports Run not completed', async () => {
    const sandbox = makeTempDir('eight76-uncompleted-')
    const repo = path.join(sandbox, 'repo')
    mkdirSync(path.join(repo, 'plans', 'demo'), { recursive: true })
    writeFileSync(
      path.join(repo, 'plans', 'demo', 'plan.md'),
      '# Demo\n\nRun: imprun_1\n'
    )

    const blocker =
      'Run imprun_1 is proposed (not completed): PR is not merged (PR state: open); complete the Run or merge the PR before finalizing.'
    const upsertCleanupReceipt = vi.fn()
    const api: RunFinalizeApi = {
      organizationId: 'org_test',
      async finalize(_orgId, runId) {
        return {
          data: {
            runId,
            dryRun: false,
            prState: 'open',
            steps: [
              { name: 'plan-import', status: 'done', detail: 'Imported.' },
              { name: 'decisions', status: 'done', detail: 'Confirmed.' },
              {
                name: 'links',
                status: 'done',
                detail: 'Commits linked: 0; PR state: open (reconciled).',
              },
              { name: 'docs-check', status: 'done', detail: 'OK.' },
              {
                name: 'children',
                status: 'done',
                detail: 'No running child executions.',
              },
              {
                name: 'worktrees',
                status: 'skipped',
                detail: 'Pending client worktree cleanup.',
              },
              {
                name: 'temp',
                status: 'skipped',
                detail: 'Pending client temp cleanup.',
              },
              {
                name: 'plan-folder',
                status: 'skipped',
                detail: blocker,
              },
              {
                name: 'receipt',
                status: 'failed',
                detail: blocker,
              },
            ],
            clientWork: [
              {
                step: 'children',
                runId,
                openChildExecutionIds: [],
                nonOwnedOpenChildExecutionIds: [],
                allExecutionIds: [],
              },
              { step: 'worktrees', runId, executionIds: [] },
              { step: 'temp', runId, executionIds: [] },
              {
                step: 'plan-folder',
                runId,
                folder: 'plans/demo',
                shouldRemove: false,
                prState: 'open',
                removePlanFolder: true,
                blockedReason: blocker,
              },
            ],
            remaining: [],
            recovery: `Resolve failed step(s): receipt. Re-run eight76 run finalize --run ${runId}.`,
            receipt: null,
          },
          error: null,
        }
      },
      upsertCleanupReceipt,
      async getExecution(_orgId, executionId) {
        return {
          data: {
            id: executionId,
            runId: 'imprun_1',
            parentExecutionId: null,
            status: 'running',
          },
          error: null,
        }
      },
    }

    const lines: string[] = []
    const code = await runFinalizeCommand(
      ['--run', 'imprun_1', '--remove-plan-folder'],
      {
        api,
        cwd: repo,
        tmpRoot: path.join(sandbox, 'tmp'),
        print: (line) => lines.push(line),
        collectBranchCommits: () => [],
        listRunWorktrees: () => [],
      }
    )

    expect(code).toBe(1)
    expect(existsSync(path.join(repo, 'plans', 'demo'))).toBe(true)
    expect(upsertCleanupReceipt).not.toHaveBeenCalled()
    expect(lines.find((l) => l.startsWith('receipt:'))).toContain('failed')
    expect(lines.find((l) => l.startsWith('receipt:'))).toContain('not completed')
    expect(lines.find((l) => l.startsWith('plan-folder:'))).toContain('Kept plans/demo')
  })
})

describe('PR lookup and squash-merge commit collection', () => {
  it('parses full GitHub PR URLs and owner/repo#number shorthands', () => {
    expect(
      parseGitHubPrUrl('https://github.com/876-workspace/876/pull/1093/files')
    ).toEqual({
      owner: '876-workspace',
      repo: '876',
      fullName: '876-workspace/876',
      number: 1093,
      remoteUrl: 'https://github.com/876-workspace/876',
      canonicalUrl: 'https://github.com/876-workspace/876/pull/1093',
    })
    expect(parseGitHubPrUrl('876-workspace/876 #1093')).toEqual({
      owner: '876-workspace',
      repo: '876',
      fullName: '876-workspace/876',
      number: 1093,
      remoteUrl: 'https://github.com/876-workspace/876',
      canonicalUrl: 'https://github.com/876-workspace/876/pull/1093',
    })
  })

  it('finds a squash-merge commit for --pr on main and skips local commits when cwd is a different repo', async () => {
    const repo = makeTempDir('eight76-squash-repo-')
    git(repo, 'init', '-b', 'main')
    git(repo, 'config', 'user.email', 'test@876.test')
    git(repo, 'config', 'user.name', 'Test')
    git(repo, 'remote', 'add', 'origin', 'git@github.com:876-workspace/876.git')
    writeFileSync(path.join(repo, 'README.md'), 'init\n')
    git(repo, 'add', '.')
    git(repo, 'commit', '-m', 'chore: initial commit')

    // Simulate squash-merge commit directly on main after feature branch deletion
    mkdirSync(path.join(repo, 'src'), { recursive: true })
    writeFileSync(path.join(repo, 'src', 'fleet.ts'), 'export const ok = true\n')
    git(repo, 'add', '.')
    git(repo, 'commit', '-m', 'fix: fleet usage visibility (#1093)')
    const squashSha = git(repo, 'rev-parse', 'HEAD')

    // Same repo on main with workingBranch already gone: discovers squash commit by (#1093)
    const found = await collectBranchCommitsFromGit(
      repo,
      { baseBranch: 'main', workingBranch: 'feat/fleet-usage' },
      undefined,
      { prUrl: 'https://github.com/876-workspace/876/pull/1093' }
    )
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({
      sha: squashSha,
      remoteUrl: 'git@github.com:876-workspace/876.git',
      paths: [{ path: 'src/fleet.ts', status: 'added' }],
    })

    // Different PR repository: must NOT collect commits from this local repo
    const wrongRepo = await collectBranchCommitsFromGit(
      repo,
      null,
      undefined,
      { prUrl: 'https://github.com/876-workspace/876-projects/pull/1093' }
    )
    expect(wrongRepo).toEqual([])
  })

  it('collects squash-merge commit and changed paths via gh fallback for a PR in another repo', async () => {
    const commits = await collectPrCommitFromGitHub(
      'https://github.com/876-workspace/876/pull/1093',
      async (args) => {
        expect(args).toContain('876-workspace/876')
        expect(args).toContain('1093')
        return {
          code: 0,
          stdout: JSON.stringify({
            state: 'MERGED',
            mergeCommit: { oid: '3b19b1ef81234567890abcdef1234567890abcde' },
            mergedAt: '2026-12-01T12:00:00Z',
            files: [
              { path: 'apps/core/src/a.ts', changeType: 'MODIFIED' },
              { path: 'apps/core/src/b.ts', changeType: 'ADDED' },
            ],
          }),
        }
      }
    )

    expect(commits).toEqual([
      {
        sha: '3b19b1ef81234567890abcdef1234567890abcde',
        parentSha: null,
        committedAt: Math.floor(Date.parse('2026-12-01T12:00:00Z') / 1000),
        remoteUrl: 'https://github.com/876-workspace/876',
        paths: [
          { path: 'apps/core/src/a.ts', status: 'modified' },
          { path: 'apps/core/src/b.ts', status: 'added' },
        ],
      },
    ])

    // runFinalizeCommand wires collectPrCommit fallback when local branch commits are empty
    const sandbox = makeTempDir('eight76-pr-fallback-')
    const { api, finalizeCalls } = createFakeApi({
      prState: 'merged',
      openChildExecutionIds: [],
    })
    const lines: string[] = []
    const code = await runFinalizeCommand(
      ['--run', 'imprun_1', '--pr', '876-workspace/876 #1093', '--dry-run'],
      {
        api,
        runGh: noGh,
        cwd: sandbox,
        print: (line) => lines.push(line),
        collectBranchCommits: () => [],
        collectPrCommit: async (url) => {
          expect(url).toBe('https://github.com/876-workspace/876/pull/1093')
          return commits
        },
        listRunWorktrees: () => [],
        listRunTempPaths: () => [],
      }
    )
    expect(code).toBe(0)
    expect(finalizeCalls[0]?.input.prUrl).toBe(
      'https://github.com/876-workspace/876/pull/1093'
    )
    expect(finalizeCalls[0]?.input.commits).toEqual(commits)
  })
})

describe('close-out on merge', () => {
  const PR_URL = 'https://github.com/876/repo/pull/42'

  function commit(cwd: string, file: string) {
    writeFileSync(path.join(cwd, file), `${file}\n`)
    git(cwd, 'add', '.')
    git(cwd, 'commit', '-m', file)
    return git(cwd, 'rev-parse', 'HEAD')
  }

  /** A clone whose `feat` branch was squash-merged into the remote's main. */
  function mergedRepo() {
    const sandbox = makeTempDir('eight76-merge-')
    const remote = path.join(sandbox, 'origin.git')
    const repo = path.join(sandbox, 'repo')
    mkdirSync(remote, { recursive: true })
    mkdirSync(repo, { recursive: true })
    git(remote, 'init', '--bare', '-b', 'main')
    git(repo, 'init', '-b', 'main')
    git(repo, 'config', 'user.email', 'test@876.test')
    git(repo, 'config', 'user.name', 'Test')
    commit(repo, 'README.md')
    git(repo, 'remote', 'add', 'origin', remote)
    git(repo, 'push', '-u', 'origin', 'main')
    const worktree = path.join(sandbox, 'wt-feat')
    git(repo, 'worktree', 'add', '-b', 'feat', worktree)
    const headOid = commit(worktree, 'feature.txt')
    git(repo, 'merge', '--squash', 'feat')
    git(repo, 'commit', '-m', 'feature (#42)')
    const mergeSha = git(repo, 'rev-parse', 'HEAD')
    git(repo, 'push', 'origin', 'main')
    return { sandbox, repo, worktree, headOid, mergeSha }
  }

  function ghReturning(fields: Record<string, unknown>) {
    return async () => ({
      code: 0,
      stdout: JSON.stringify({
        state: 'MERGED',
        mergedAt: '2026-12-04T12:00:00Z',
        baseRefName: 'main',
        headRefName: 'feat',
        title: 'Close PROJ-1',
        body: 'Also INV-37.',
        ...fields,
      }),
    })
  }

  async function finalize(
    fixture: ReturnType<typeof mergedRepo>,
    options: {
      runGh?: Parameters<typeof runFinalizeCommand>[1]['runGh']
      args?: string[]
    } = {}
  ) {
    const fake = createFakeApi({
      prState: 'merged',
      openChildExecutionIds: [],
      executions: {
        agex_root: {
          id: 'agex_root',
          runId: 'imprun_1',
          parentExecutionId: null,
          status: 'running',
        },
      },
    })
    const lines: string[] = []
    const code = await runFinalizeCommand(
      options.args ?? ['--run', 'imprun_1', '--pr', PR_URL],
      {
        api: fake.api,
        cwd: fixture.repo,
        selfExecutionId: 'agex_root',
        runGh:
          options.runGh ??
          ghReturning({
            mergeCommit: { oid: fixture.mergeSha },
            headRefOid: fixture.headOid,
          }),
        print: (line) => lines.push(line),
        collectBranchCommits: () => [],
        collectPrCommit: () => [],
        listRunWorktrees: () => [],
        listRunTempPaths: () => [],
      }
    )
    const worktrees = lines.find((l) => l.startsWith('worktrees:'))
    return { ...fake, lines, code, worktrees }
  }

  const branches = (repo: string) =>
    git(repo, 'branch', '--format=%(refname:short)').split('\n')

  it('sends verified merge evidence and removes the clean head-branch worktree and branch', async () => {
    const fixture = mergedRepo()

    const result = await finalize(fixture)

    expect(result.code).toBe(0)
    expect(result.finalizeCalls[0]?.input).toMatchObject({
      mergeEvidence: {
        prUrl: PR_URL,
        state: 'merged',
        mergeCommitSha: fixture.mergeSha,
        mergedAt: Date.parse('2026-12-04T12:00:00Z') / 1000,
        source: 'client-gh',
      },
      prTitle: 'Close PROJ-1',
      prBody: 'Also INV-37.',
    })
    expect(existsSync(fixture.worktree)).toBe(false)
    expect(branches(fixture.repo)).toEqual(['main'])
    expect(result.worktrees).toContain('worktrees: done')
    expect(result.worktrees).toContain('Deleted the local branch.')
  })

  it('sends merge evidence for a pull request in an unregistered repository', async () => {
    const fixture = mergedRepo()
    const prUrl = 'https://github.com/876-workspace/876/pull/1107'

    const result = await finalize(fixture, {
      args: ['--run', 'imprun_1', '--pr', prUrl],
    })

    expect(result.finalizeCalls[0]?.input.mergeEvidence).toMatchObject({
      prUrl,
      state: 'merged',
      mergeCommitSha: fixture.mergeSha,
      source: 'client-gh',
    })
  })

  it('keeps a dirty head-branch worktree and its branch', async () => {
    const fixture = mergedRepo()
    writeFileSync(path.join(fixture.worktree, 'uncommitted.txt'), 'wip\n')

    const result = await finalize(fixture)

    expect(existsSync(fixture.worktree)).toBe(true)
    expect(branches(fixture.repo)).toContain('feat')
    expect(result.worktrees).toContain('(dirty)')
    expect(result.receiptUpserts[0]?.remaining).toContain(fixture.worktree)
  })

  it('keeps a local branch with commits made after the merged head', async () => {
    const fixture = mergedRepo()
    commit(fixture.worktree, 'later.txt')

    const result = await finalize(fixture)

    expect(existsSync(fixture.worktree)).toBe(false)
    expect(branches(fixture.repo)).toContain('feat')
    expect(result.worktrees).toContain('commits outside the merge')
  })

  it('changes nothing in a dry run', async () => {
    const fixture = mergedRepo()

    const result = await finalize(fixture, {
      args: ['--run', 'imprun_1', '--pr', PR_URL, '--dry-run'],
    })

    expect(existsSync(fixture.worktree)).toBe(true)
    expect(branches(fixture.repo)).toContain('feat')
    expect(result.worktrees).toContain('would remove')
  })

  it('sends no evidence when the merge commit is not on the base branch', async () => {
    const fixture = mergedRepo()
    const unmerged = commit(fixture.worktree, 'elsewhere.txt')

    const result = await finalize(fixture, {
      runGh: ghReturning({ mergeCommit: { oid: unmerged } }),
    })

    expect(result.finalizeCalls[0]?.input.mergeEvidence).toBeUndefined()
    expect(result.lines.join('\n')).toContain('is not on origin/main')
  })

  it.each([
    [{ code: 1, stdout: '', missing: true }, 'gh is not installed'],
    [
      { code: 4, stdout: '', stderr: 'run gh auth login' },
      'gh is not authenticated',
    ],
  ])('says why gh gave no evidence and continues', async (failure, reason) => {
    const fixture = mergedRepo()

    const result = await finalize(fixture, { runGh: async () => failure })

    expect(result.lines.join('\n')).toContain(reason)
    expect(result.finalizeCalls[0]?.input.mergeEvidence).toBeUndefined()
    expect(existsSync(fixture.worktree)).toBe(true)
  })

  it("uses the calling session's Run when --run is omitted", async () => {
    const fixture = mergedRepo()

    const result = await finalize(fixture, { args: ['--pr', PR_URL] })

    expect(result.finalizeCalls[0]?.runId).toBe('imprun_1')
  })

  it('names --run when the calling session has no Run', async () => {
    const { api, finalizeCalls } = createFakeApi()
    const lines: string[] = []

    const code = await runFinalizeCommand(['--pr', PR_URL], {
      api,
      cwd: makeTempDir('eight76-no-run-'),
      selfExecutionId: null,
      runGh: noGh,
      print: (line) => lines.push(line),
    })

    expect(code).toBe(1)
    expect(lines[0]).toContain('pass --run <id>')
    expect(finalizeCalls).toEqual([])
  })

  it('stops a live local worker whose session record is already closed', async () => {
    const { api } = createFakeApi({
      executions: {
        agex_child1: {
          id: 'agex_child1',
          runId: 'imprun_1',
          parentExecutionId: 'agex_root',
          status: 'canceled',
        },
      },
    })
    const calls: string[] = []

    const outcome = await cancelAndWaitChildOnDaemon(
      makeTempDir('eight76-closed-child-'),
      api,
      'imprun_1',
      'agex_child1',
      500,
      {
        createDaemonClient: () =>
          ({
            call: async (method: string) => {
              calls.push(method)
              if (method === 'status')
                return {
                  processes: [
                    {
                      executionId: 'agex_child1',
                      managed: true,
                      phase: 'running',
                    },
                  ],
                }
              if (method === 'cancel') return { cancelled: true }
              return { event: { type: 'exited' } }
            },
          }) as unknown as DaemonClient,
      }
    )

    expect(outcome).toEqual({ status: 'stopped' })
    expect(calls).toContain('cancel')
  })
})

describe('Briefs and dry-run blockers', () => {
  it('parses --complete-briefs as a list of keys', () => {
    expect(
      parseRunFinalizeArgs(['--run', 'imprun_1', '--complete-briefs', 'A, B'])
    ).toMatchObject({ completeBriefs: ['A', 'B'] })
    expect(
      parseRunFinalizeArgs(['--run', 'imprun_1', '--complete-briefs'])
    ).toHaveProperty('error')
  })

  it('sends the keys and prints the briefs step and the dry-run blockers the server returned', async () => {
    const sandbox = makeTempDir('eight76-briefs-')
    const { api, finalizeCalls } = createFakeApi({ openChildExecutionIds: [] })
    const answer = api.finalize.bind(api)
    api.finalize = async (organizationId, runId, input) => {
      const res = await answer(organizationId, runId, input)
      if (!res.data) return res
      const steps = res.data.steps.map((step) =>
        step.name === 'receipt'
          ? {
              ...step,
              detail:
                'Dry run: cleanup receipt not written. These stop it: briefs: C.',
            }
          : step
      )
      steps.push({
        name: 'briefs',
        status: 'skipped',
        detail: 'Would close: A, B.',
      })
      return { ...res, data: { ...res.data, steps } }
    }

    const lines: string[] = []
    await runFinalizeCommand(
      ['--run', 'imprun_1', '--complete-briefs', 'A,B', '--dry-run'],
      {
        api,
        cwd: sandbox,
        tmpRoot: path.join(sandbox, 'tmp'),
        print: (line) => lines.push(line),
        collectBranchCommits: () => [],
        listRunWorktrees: () => [],
      }
    )

    expect(finalizeCalls[0]?.input.completeBriefs).toEqual(['A', 'B'])
    expect(lines.find((l) => l.startsWith('briefs:'))).toContain(
      'Would close: A, B.'
    )
    expect(lines.find((l) => l.startsWith('receipt:'))).toContain(
      'These stop it: briefs: C.'
    )
  })
})
