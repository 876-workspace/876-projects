import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const issues = vi.hoisted(() => ({
  moveForClaim: vi.fn(),
  restoreAfterLapsedClaim: vi.fn(),
}))
vi.mock('../issues/index.js', () => ({
  moveForClaim: issues.moveForClaim,
  restoreAfterLapsedClaim: issues.restoreAfterLapsedClaim,
  createIssueTransaction: (tx: unknown) => tx,
}))

import {
  CLAIM_LAPSE_SECONDS,
  ClaimRefusedError,
  claimIssue,
  claimRefusal,
  locateClaims,
  releaseForExecutions,
  releaseLapsed,
  type ClaimRequest,
} from './issue-claim.service.js'

type Exec = {
  id: string
  status: string
  finishedAt: bigint | null
  sessionOutcome: string | null
  harnessKey: string | null
  parentExecutionId: string | null
  lastServerActivityAt: bigint | null
  runtimeBinding: { runtimeStatus: string; heartbeatAt: bigint | null } | null
}
type Claim = Record<string, any>

/** An in-memory transaction. `serialized` runs one transaction at a time, as the advisory lock does. */
function createStore() {
  const claims: Claim[] = []
  const executions = new Map<string, Exec>()
  const issueStatus = new Map<string, string>()
  const issueCategories = new Map<string, string>()
  let tail: Promise<unknown> = Promise.resolve()
  const live = (claim: Claim) => {
    const execution = executions.get(claim.executionId)!
    return (
      claim.releasedAt === null &&
      execution.finishedAt === null &&
      execution.sessionOutcome === null &&
      ['queued', 'running'].includes(execution.status)
    )
  }
  const withExecution = (claim: Claim) => ({
    ...claim,
    execution: executions.get(claim.executionId),
    issue: {
      workflowState: {
        category: issueCategories.get(claim.issueId) ?? 'unstarted',
      },
    },
  })
  const matches = (claim: Claim, where: Record<string, any>) => {
    if (where.tenantId && claim.tenantId !== where.tenantId) return false
    if (where.issueId && claim.issueId !== where.issueId) return false
    if (typeof where.issueId === 'object' && where.issueId?.in) return false
    if (where.executionId !== undefined) {
      const wanted = where.executionId
      if (typeof wanted === 'string' && claim.executionId !== wanted)
        return false
      if (wanted?.in && !wanted.in.includes(claim.executionId)) return false
    }
    if (where.id?.in && !where.id.in.includes(claim.id)) return false
    if (where.repository && claim.repository !== where.repository) return false
    if (where.branch !== undefined && claim.branch !== where.branch)
      return false
    if (where.scopePaths?.isEmpty === false && claim.scopePaths.length === 0)
      return false
    if (where.releasedAt === null && claim.releasedAt !== null) return false
    if (where.execution && !live(claim)) return false
    return true
  }
  const tx = {
    $executeRaw: vi.fn(async () => 1),
    $executeRawUnsafe: vi.fn(async (_sql: string) => 0),
    issueClaim: {
      findFirst: vi.fn(async ({ where }: any) =>
        claims.find((claim) => matches(claim, where)) ?? null
      ),
      findMany: vi.fn(async ({ where }: any) =>
        claims.filter((claim) => matches(claim, where)).map(withExecution)
      ),
      count: vi.fn(
        async ({ where }: any) =>
          claims.filter((claim) => matches(claim, where)).length
      ),
      create: vi.fn(async ({ data }: any) => {
        const row = { ...data, releasedAt: null, releaseReason: null }
        claims.push(row)
        return row
      }),
      update: vi.fn(async ({ where, data }: any) => {
        Object.assign(claims.find((claim) => claim.id === where.id)!, data)
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        const hit = claims.filter((claim) => matches(claim, where))
        for (const claim of hit) Object.assign(claim, data)
        return { count: hit.length }
      }),
    },
    execution: {
      findFirst: vi.fn(async ({ where }: any) => {
        const execution = executions.get(where.id)
        return execution
          ? { parentExecutionId: execution.parentExecutionId }
          : null
      }),
    },
    tenant: {
      findUnique: vi.fn(async () => ({ organizationId: 'org_1' })),
    },
  }
  return {
    claims,
    executions,
    issueStatus,
    issueCategories,
    tx: tx as any,
    addExecution(id: string, patch: Partial<Exec> = {}) {
      executions.set(id, {
        id,
        status: 'running',
        finishedAt: null,
        sessionOutcome: null,
        harnessKey: 'codex',
        parentExecutionId: null,
        lastServerActivityAt: null,
        runtimeBinding: null,
        ...patch,
      })
    },
    setIssueCategory(issueId: string, category: string) {
      issueCategories.set(issueId, category)
    },
    /** Each call is its own transaction, run one after another. */
    serialized<T>(work: () => Promise<T>): Promise<T> {
      const run = tail.then(work, work)
      tail = run.catch(() => undefined)
      return run
    },
  }
}

const base = (patch: Partial<ClaimRequest> = {}): ClaimRequest => ({
  organizationId: 'org_1',
  tenantId: 't_1',
  projectId: 'p_1',
  issueId: 'i_1',
  runId: 'run_a',
  executionId: 'ex_a',
  harnessKey: 'codex',
  machineId: 'hz-main',
  timestamp: 1000n,
  ...patch,
})

beforeEach(() => {
  issues.moveForClaim.mockReset()
  issues.restoreAfterLapsedClaim.mockReset()
  issues.moveForClaim.mockResolvedValue({
    moved: true,
    previousStatus: 'todo',
    previousStateId: 'wfs_todo',
    startedStatus: 'in-progress',
  })
})

describe('claimIssue', () => {
  const originalEnforcement = process.env.ISSUE_CLAIMS_ENFORCEMENT
  afterEach(() => {
    if (originalEnforcement === undefined)
      delete process.env.ISSUE_CLAIMS_ENFORCEMENT
    else process.env.ISSUE_CLAIMS_ENFORCEMENT = originalEnforcement
  })

  it.each([
    ['unset', undefined],
    ['on', 'on'],
  ])('still refuses a second Run when enforcement is %s', async (_t, value) => {
    if (value === undefined) delete process.env.ISSUE_CLAIMS_ENFORCEMENT
    else process.env.ISSUE_CLAIMS_ENFORCEMENT = value
    const store = createStore()
    store.addExecution('ex_a')
    store.addExecution('ex_b')
    await claimIssue(store.tx, base())
    const refusal = await claimIssue(
      store.tx,
      base({ runId: 'run_b', executionId: 'ex_b' })
    ).catch((error) => error)
    expect(refusal).toBeInstanceOf(ClaimRefusedError)
    expect(store.claims).toHaveLength(1)
  })

  it('still refuses a second Run when enforcement is off', async () => {
    process.env.ISSUE_CLAIMS_ENFORCEMENT = 'off'
    const store = createStore()
    store.addExecution('ex_a')
    store.addExecution('ex_b')
    await claimIssue(store.tx, base())
    const refusal = await claimIssue(
      store.tx,
      base({ runId: 'run_b', executionId: 'ex_b' })
    ).catch((error) => error)
    expect(refusal).toBeInstanceOf(ClaimRefusedError)
    expect(refusal.code).toBe('ISSUE_CLAIMED')
    expect(store.claims).toHaveLength(1)
    expect(issues.moveForClaim).toHaveBeenCalledTimes(1)
  })

  it('records an overlapping scope claim without refusing when enforcement is off', async () => {
    process.env.ISSUE_CLAIMS_ENFORCEMENT = 'off'
    const store = createStore()
    store.addExecution('ex_a')
    store.addExecution('ex_b')
    const scoped = (patch: Partial<ClaimRequest>) =>
      base({
        repository: 'github.com/acme/repo',
        branch: 'feature/x',
        ...patch,
      })
    await claimIssue(store.tx, scoped({ scopePaths: ['apps/api/src/**'] }))
    await claimIssue(
      store.tx,
      scoped({
        issueId: 'i_2',
        runId: 'run_b',
        executionId: 'ex_b',
        scopePaths: ['apps/api/src/modules/**'],
      })
    )
    expect(store.claims).toHaveLength(2)
  })

  it('claims the Issue, moves it to the started state and records the previous one', async () => {
    const store = createStore()
    store.addExecution('ex_a')
    const result = await claimIssue(store.tx, base())
    expect(result.created).toBe(true)
    expect(issues.moveForClaim).toHaveBeenCalledOnce()
    expect(store.claims[0]).toMatchObject({
      issueId: 'i_1',
      executionId: 'ex_a',
      previousStatus: 'todo',
      previousStateId: 'wfs_todo',
      startedStatus: 'in-progress',
      joined: false,
      machineId: 'hz-main',
    })
  })

  it('records no previous state when the Issue was already started', async () => {
    issues.moveForClaim.mockResolvedValue({
      moved: false,
      previousStatus: null,
      previousStateId: null,
      startedStatus: null,
    })
    const store = createStore()
    store.addExecution('ex_a')
    await claimIssue(store.tx, base())
    expect(store.claims[0]).toMatchObject({
      previousStatus: null,
      startedStatus: null,
    })
  })

  it('is idempotent for the same session', async () => {
    const store = createStore()
    store.addExecution('ex_a')
    await claimIssue(store.tx, base())
    const again = await claimIssue(store.tx, base({ timestamp: 1100n }))
    expect(again.created).toBe(false)
    expect(store.claims).toHaveLength(1)
    expect(store.claims[0]!.lastHeartbeatAt).toBe(1100n)
  })

  it('refuses ISSUE_CLAIMED for a live claim of another Run and names the holder', async () => {
    const store = createStore()
    store.addExecution('ex_a')
    store.addExecution('ex_b')
    await claimIssue(store.tx, base({ timestamp: 1000n }))
    const refusal = await claimIssue(
      store.tx,
      base({ runId: 'run_b', executionId: 'ex_b', timestamp: 1000n + 840n })
    ).catch((error) => error)
    expect(refusal).toBeInstanceOf(ClaimRefusedError)
    expect(refusal.code).toBe('ISSUE_CLAIMED')
    expect(refusal.options.params.holder).toBe(
      'codex on hz-main (session ex_a, 14 min)'
    )
    expect(claimRefusal(refusal)?.message).toBe(
      'This Issue is already in progress, held by codex on hz-main (session ex_a, 14 min). Pick other work, or pass join: true when it is the same delivery, a review or a fix.'
    )
    expect(claimRefusal(new Error('x'))).toBeNull()
    expect(store.claims).toHaveLength(1)
  })

  it('allows join for another Run and leaves the status alone', async () => {
    const store = createStore()
    store.addExecution('ex_a')
    store.addExecution('ex_b')
    await claimIssue(store.tx, base())
    await claimIssue(
      store.tx,
      base({ runId: 'run_b', executionId: 'ex_b', join: true })
    )
    expect(store.claims).toHaveLength(2)
    expect(store.claims[1]).toMatchObject({ joined: true, previousStatus: null })
    expect(issues.moveForClaim).toHaveBeenCalledTimes(1)
  })

  it('lets the same Run share its Issue without join', async () => {
    const store = createStore()
    store.addExecution('ex_a')
    store.addExecution('ex_b')
    await claimIssue(store.tx, base())
    await claimIssue(store.tx, base({ executionId: 'ex_b' }))
    expect(store.claims).toHaveLength(2)
  })

  it('never refuses a child that claims an Issue held by its parent on another Run', async () => {
    const store = createStore()
    store.addExecution('ex_parent')
    store.addExecution('ex_child', { parentExecutionId: 'ex_parent' })
    await claimIssue(
      store.tx,
      base({ runId: 'run_parent', executionId: 'ex_parent' })
    )
    const claimed = await claimIssue(
      store.tx,
      base({
        runId: 'run_child',
        executionId: 'ex_child',
        parentExecutionId: 'ex_parent',
      })
    )
    expect(claimed.created).toBe(true)
    expect(store.claims).toHaveLength(2)
    expect(store.claims[1]).toMatchObject({
      executionId: 'ex_child',
      joined: true,
    })
  })

  it('never refuses a parent that claims an Issue held by its child on another Run', async () => {
    const store = createStore()
    store.addExecution('ex_parent')
    store.addExecution('ex_child', { parentExecutionId: 'ex_parent' })
    await claimIssue(
      store.tx,
      base({
        runId: 'run_child',
        executionId: 'ex_child',
        parentExecutionId: 'ex_parent',
      })
    )
    const claimed = await claimIssue(
      store.tx,
      base({ runId: 'run_parent', executionId: 'ex_parent' })
    )
    expect(claimed.created).toBe(true)
    expect(store.claims).toHaveLength(2)
    expect(store.claims[1]).toMatchObject({
      executionId: 'ex_parent',
      joined: true,
    })
  })

  it('ignores claims of ended sessions', async () => {
    const store = createStore()
    store.addExecution('ex_a', { finishedAt: 1200n, status: 'completed' })
    store.addExecution('ex_b')
    await claimIssue(store.tx, base())
    await claimIssue(store.tx, base({ runId: 'run_b', executionId: 'ex_b' }))
    expect(store.claims).toHaveLength(2)
  })

  describe('scope', () => {
    const scoped = (patch: Partial<ClaimRequest>) =>
      base({
        repository: 'github.com/acme/repo',
        branch: 'feature/x',
        ...patch,
      })

    it('refuses SCOPE_CONFLICT for an overlapping scope on the same repository and branch', async () => {
      const store = createStore()
      store.addExecution('ex_a')
      store.addExecution('ex_b')
      await claimIssue(
        store.tx,
        scoped({ scopePaths: ['apps/api/src/**'] })
      )
      const refusal = await claimIssue(
        store.tx,
        scoped({
          issueId: 'i_2',
          runId: 'run_b',
          executionId: 'ex_b',
          scopePaths: ['apps/api/src/modules/**'],
        })
      ).catch((error) => error)
      expect(refusal).toBeInstanceOf(ClaimRefusedError)
      expect(refusal.code).toBe('SCOPE_CONFLICT')
      expect(refusal.options.params.holder).toContain('ex_a')
    })

    // A claim made for a launch on another machine has no repository, so two
    // overlapping scopes passed until the daemon there named it.
    it('refuses the second launch once its machine names repository and branch', async () => {
      const store = createStore()
      store.addExecution('ex_a')
      store.addExecution('ex_b')
      await claimIssue(store.tx, scoped({ scopePaths: ['apps/api/src/**'] }))
      await claimIssue(
        store.tx,
        base({
          issueId: 'i_2',
          runId: 'run_b',
          executionId: 'ex_b',
          scopePaths: ['apps/api/src/modules/**'],
        })
      )
      const locate = (branch: string) =>
        locateClaims(store.tx, {
          tenantId: 't_1',
          executionId: 'ex_b',
          repository: 'git@github.com:Acme/repo.git',
          branch,
          timestamp: 1100n,
        })
      const refusal = await locate('feature/x').catch((error) => error)
      expect(refusal).toMatchObject({ code: 'SCOPE_CONFLICT' })
      expect(store.claims[1]!.repository).toBeNull()

      await expect(locate('feature/other')).resolves.toBe(1)
      expect(store.claims[1]).toMatchObject({
        repository: 'github.com/acme/repo',
        branch: 'feature/other',
      })
    })

    it('conflicts across raw remote URL forms of the same repository', async () => {
      const store = createStore()
      store.addExecution('ex_a')
      store.addExecution('ex_b')
      await claimIssue(
        store.tx,
        scoped({
          repository: 'git@github.com:Acme/repo.git',
          scopePaths: ['apps/api/src/**'],
        })
      )
      expect(store.claims[0].repository).toBe('github.com/acme/repo')
      const refusal = await claimIssue(
        store.tx,
        scoped({
          repository: 'https://github.com/acme/repo',
          issueId: 'i_2',
          runId: 'run_b',
          executionId: 'ex_b',
          scopePaths: ['apps/api/src/modules/**'],
        })
      ).catch((error) => error)
      expect(refusal).toBeInstanceOf(ClaimRefusedError)
      expect(refusal.code).toBe('SCOPE_CONFLICT')
    })

    it('does not conflict when scopes are disjoint, branches differ, or one has no scope', async () => {
      const store = createStore()
      for (const id of ['ex_a', 'ex_b', 'ex_c', 'ex_d']) store.addExecution(id)
      await claimIssue(store.tx, scoped({ scopePaths: ['apps/api/**'] }))
      await claimIssue(
        store.tx,
        scoped({ issueId: 'i_2', executionId: 'ex_b', scopePaths: ['sdk/**'] })
      )
      await claimIssue(
        store.tx,
        scoped({
          issueId: 'i_3',
          executionId: 'ex_c',
          branch: 'other',
          scopePaths: ['apps/api/**'],
        })
      )
      await claimIssue(
        store.tx,
        scoped({ issueId: 'i_4', executionId: 'ex_d', scopePaths: [] })
      )
      expect(store.claims).toHaveLength(4)
    })

    it("never conflicts with the claimant's own orchestrator", async () => {
      const store = createStore()
      store.addExecution('ex_a')
      store.addExecution('ex_b', { parentExecutionId: 'ex_a' })
      await claimIssue(store.tx, scoped({ scopePaths: ['apps/api/**'] }))
      await claimIssue(
        store.tx,
        scoped({
          issueId: 'i_2',
          executionId: 'ex_b',
          parentExecutionId: 'ex_a',
          scopePaths: ['apps/api/**'],
        })
      )
      expect(store.claims).toHaveLength(2)
    })
  })

  it('lets exactly one of two concurrent claims win', async () => {
    const store = createStore()
    store.addExecution('ex_a')
    store.addExecution('ex_b')
    const results = await Promise.allSettled([
      store.serialized(() => claimIssue(store.tx, base())),
      store.serialized(() =>
        claimIssue(store.tx, base({ runId: 'run_b', executionId: 'ex_b' }))
      ),
    ])
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    const rejected = results.find((r) => r.status === 'rejected') as
      | PromiseRejectedResult
      | undefined
    expect(rejected?.reason).toMatchObject({ code: 'ISSUE_CLAIMED' })
    expect(store.claims).toHaveLength(1)
  })

  it('takes the Issue lock before checking, in a fixed key order', async () => {
    const store = createStore()
    store.addExecution('ex_a')
    await claimIssue(
      store.tx,
      base({ repository: 'r', branch: 'b', scopePaths: ['a/**'] })
    )
    expect(store.tx.$executeRaw).toHaveBeenCalledTimes(2)
  })
})

describe('release', () => {
  it('releases an ended execution during reconciliation even with a recent heartbeat', async () => {
    const store = createStore()
    store.addExecution('ex_a')
    await claimIssue(store.tx, base())
    store.addExecution('ex_a', { finishedAt: 1001n, status: 'completed' })
    expect(await releaseLapsed(store.tx, 't_1', 1002n)).toEqual({
      released: 1,
      restored: 0,
    })
    expect(store.claims[0]).toMatchObject({
      releasedAt: 1002n,
      releaseReason: 'ended',
    })
    expect(store.tx.issueClaim.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: expect.arrayContaining([
            {
              execution: {
                OR: [
                  { finishedAt: { not: null } },
                  { sessionOutcome: { not: null } },
                  { status: { notIn: ['queued', 'running'] } },
                ],
              },
            },
          ]),
        }),
        take: 200,
      })
    )
  })

  it('releases the claims of ended sessions without touching the Issue status', async () => {
    const store = createStore()
    store.addExecution('ex_a')
    await claimIssue(store.tx, base())
    const count = await releaseForExecutions(
      store.tx,
      't_1',
      ['ex_a'],
      'ended',
      2000n
    )
    expect(count).toBe(1)
    expect(store.claims[0]).toMatchObject({
      releasedAt: 2000n,
      releaseReason: 'ended',
    })
    expect(issues.restoreAfterLapsedClaim).not.toHaveBeenCalled()
  })

  it('releases a live heartbeat claim when its Issue is completed, without restoring status', async () => {
    const store = createStore()
    const now = 1000n + CLAIM_LAPSE_SECONDS + 1n
    store.addExecution('ex_a', { lastServerActivityAt: now })
    await claimIssue(store.tx, base())
    store.setIssueCategory('i_1', 'completed')
    const result = await releaseLapsed(store.tx, 't_1', now)
    expect(result).toEqual({ released: 1, restored: 0 })
    expect(store.claims[0]).toMatchObject({
      releasedAt: now,
      releaseReason: 'issue-moved',
    })
    expect(issues.restoreAfterLapsedClaim).not.toHaveBeenCalled()
    expect(store.tx.issueClaim.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: expect.arrayContaining([
            {
              issue: {
                workflowState: {
                  category: { in: ['completed', 'canceled'] },
                },
              },
            },
          ]),
        }),
      })
    )
  })

  it('releases a silent claim of a gone process as lapsed and restores the previous state', async () => {
    const store = createStore()
    store.addExecution('ex_a', {
      runtimeBinding: { runtimeStatus: 'lost', heartbeatAt: 1000n },
    })
    await claimIssue(store.tx, base())
    issues.restoreAfterLapsedClaim.mockResolvedValue(true)
    const now = 1000n + CLAIM_LAPSE_SECONDS + 1n
    const result = await releaseLapsed(store.tx, 't_1', now)
    expect(result).toEqual({ released: 1, restored: 1 })
    expect(store.claims[0]).toMatchObject({
      releasedAt: now,
      releaseReason: 'lapsed',
    })
    expect(issues.restoreAfterLapsedClaim).toHaveBeenCalledWith(
      'org_1',
      'i_1',
      { startedStatus: 'in-progress', previousStatus: 'todo' },
      store.tx,
      expect.objectContaining({ type: 'system' })
    )
  })

  it('rolls back to a savepoint when a restore throws, so the transaction stays usable', async () => {
    const store = createStore()
    store.addExecution('ex_a', {
      runtimeBinding: { runtimeStatus: 'lost', heartbeatAt: 1000n },
    })
    await claimIssue(store.tx, base())
    // Model Postgres: a failed statement aborts the transaction until rollback.
    let aborted = false
    const statements: string[] = []
    store.tx.$executeRawUnsafe.mockImplementation(async (sql: string) => {
      statements.push(sql)
      if (sql.startsWith('ROLLBACK TO')) aborted = false
      return 0
    })
    const count = store.tx.issueClaim.count
    store.tx.issueClaim.count = vi.fn(async (args: unknown) => {
      if (aborted) throw new Error('current transaction is aborted')
      return count(args)
    })
    issues.restoreAfterLapsedClaim.mockImplementation(async () => {
      aborted = true
      throw new Error('restore failed')
    })
    const now = 1000n + CLAIM_LAPSE_SECONDS + 1n
    const result = await releaseLapsed(store.tx, 't_1', now)
    expect(result).toEqual({ released: 1, restored: 0 })
    expect(statements).toEqual([
      'SAVEPOINT claim_restore',
      'ROLLBACK TO SAVEPOINT claim_restore',
    ])
    expect(aborted).toBe(false)
    await expect(
      store.tx.issueClaim.count({ where: { tenantId: 't_1' } })
    ).resolves.toBeGreaterThanOrEqual(0)
  })

  it('releases the savepoint after a successful restore', async () => {
    const store = createStore()
    store.addExecution('ex_a', {
      runtimeBinding: { runtimeStatus: 'lost', heartbeatAt: 1000n },
    })
    await claimIssue(store.tx, base())
    issues.restoreAfterLapsedClaim.mockResolvedValue(true)
    await releaseLapsed(store.tx, 't_1', 1000n + CLAIM_LAPSE_SECONDS + 1n)
    expect(store.tx.$executeRawUnsafe.mock.calls.map((call: unknown[]) => call[0])).toEqual([
      'SAVEPOINT claim_restore',
      'RELEASE SAVEPOINT claim_restore',
    ])
  })

  it('keeps a claim whose session still beats, or whose process is still alive', async () => {
    const store = createStore()
    store.addExecution('ex_a', {
      lastServerActivityAt: 1000n + CLAIM_LAPSE_SECONDS,
      runtimeBinding: { runtimeStatus: 'lost', heartbeatAt: null },
    })
    store.addExecution('ex_b', {
      runtimeBinding: { runtimeStatus: 'running', heartbeatAt: null },
    })
    await claimIssue(store.tx, base())
    await claimIssue(
      store.tx,
      base({ issueId: 'i_2', runId: 'run_b', executionId: 'ex_b' })
    )
    const result = await releaseLapsed(
      store.tx,
      't_1',
      1000n + CLAIM_LAPSE_SECONDS + 30n
    )
    expect(result).toEqual({ released: 0, restored: 0 })
  })

  it('releases a claim whose session has no runtime binding and no heartbeat', async () => {
    const store = createStore()
    store.addExecution('ex_a', {})
    await claimIssue(store.tx, base())
    const now = 1000n + CLAIM_LAPSE_SECONDS + 1n
    const result = await releaseLapsed(store.tx, 't_1', now)
    expect(result.released).toBe(1)
    expect(store.claims[0]).toMatchObject({ releasedAt: now, releaseReason: 'lapsed' })
  })

  it('releases a claim whose live binding stopped beating', async () => {
    const store = createStore()
    store.addExecution('ex_a', {
      runtimeBinding: { runtimeStatus: 'running', heartbeatAt: 1000n },
    })
    await claimIssue(store.tx, base())
    const result = await releaseLapsed(store.tx, 't_1', 1000n + CLAIM_LAPSE_SECONDS + 1n)
    expect(result.released).toBe(1)
  })

  it('does not restore when another live claim still holds the Issue', async () => {
    const store = createStore()
    store.addExecution('ex_a', {
      runtimeBinding: { runtimeStatus: 'exited', heartbeatAt: null },
    })
    store.addExecution('ex_b', {
      lastServerActivityAt: 1000n + CLAIM_LAPSE_SECONDS,
    })
    await claimIssue(store.tx, base())
    await claimIssue(
      store.tx,
      base({ runId: 'run_b', executionId: 'ex_b', join: true })
    )
    const result = await releaseLapsed(
      store.tx,
      't_1',
      1000n + CLAIM_LAPSE_SECONDS + 1n
    )
    expect(result).toEqual({ released: 1, restored: 0 })
    expect(issues.restoreAfterLapsedClaim).not.toHaveBeenCalled()
  })

  it('reports no restore when a report already moved the Issue', async () => {
    const store = createStore()
    store.addExecution('ex_a', {
      runtimeBinding: { runtimeStatus: 'lost', heartbeatAt: null },
    })
    await claimIssue(store.tx, base())
    issues.restoreAfterLapsedClaim.mockResolvedValue(false)
    const result = await releaseLapsed(
      store.tx,
      't_1',
      1000n + CLAIM_LAPSE_SECONDS + 1n
    )
    expect(result).toEqual({ released: 1, restored: 0 })
  })
})
