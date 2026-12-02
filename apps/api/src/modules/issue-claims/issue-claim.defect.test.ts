import { beforeEach, describe, expect, it, vi } from 'vitest'

type Row = Record<string, any>
const world = vi.hoisted(() => ({
  issues: [] as Record<string, any>[],
  created: 0,
}))
vi.mock('../issues/index.js', () => ({
  moveForClaim: vi.fn(async () => ({
    moved: true,
    previousStatus: 'todo',
    previousStateId: 'wfs_todo',
    startedStatus: 'in-progress',
  })),
  restoreAfterLapsedClaim: vi.fn(),
  createIssueTransaction: (tx: unknown) => tx,
  createIssueInTransaction: vi.fn(async (_tx: unknown, params: any) => {
    world.created += 1
    const issue = {
      id: params.id,
      identifier: `PROJ-${world.issues.length + 1}`,
      completedAt: null,
      canceledAt: null,
      deletedAt: null,
      archivedAt: null,
    }
    world.issues.push(issue)
    return issue
  }),
}))

import { claimOrCreateDefect, type DefectClaimRequest } from './issue-claim.defect.js'
import { ClaimRefusedError } from './issue-claim.service.js'

function createStore() {
  const claims: Row[] = []
  const fingerprints: Row[] = []
  const comments: Row[] = []
  const executions = new Map<string, Row>()
  let tail: Promise<unknown> = Promise.resolve()
  const live = (claim: Row) => {
    const execution = executions.get(claim.executionId)!
    return (
      claim.releasedAt === null &&
      execution.finishedAt === null &&
      execution.sessionOutcome === null &&
      ['queued', 'running'].includes(execution.status)
    )
  }
  const matches = (claim: Row, where: Row) => {
    for (const key of ['tenantId', 'issueId', 'executionId', 'repository'])
      if (typeof where[key] === 'string' && claim[key] !== where[key])
        return false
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
    $executeRawUnsafe: vi.fn(async () => 0),
    issueClaim: {
      findFirst: vi.fn(async ({ where }: any) =>
        claims.find((claim) => matches(claim, where)) ?? null
      ),
      findMany: vi.fn(async ({ where }: any) =>
        claims
          .filter((claim) => matches(claim, where))
          .map((claim) => ({ ...claim, execution: executions.get(claim.executionId) }))
      ),
      create: vi.fn(async ({ data }: any) => {
        const row = { ...data, releasedAt: null, releaseReason: null }
        claims.push(row)
        return row
      }),
      update: vi.fn(async ({ where, data }: any) => {
        Object.assign(claims.find((claim) => claim.id === where.id)!, data)
      }),
    },
    issueFingerprint: {
      findFirst: vi.fn(async ({ where }: any) => {
        const row = fingerprints.find(
          (fp) =>
            fp.fingerprint === where.fingerprint &&
            fp.projectId === where.projectId &&
            fp.closedAt === null
        )
        return row
          ? { ...row, issue: world.issues.find((i) => i.id === row.issueId) }
          : null
      }),
      create: vi.fn(async ({ data }: any) => {
        // The partial unique index: one open row per fingerprint and Project.
        if (
          fingerprints.some(
            (fp) =>
              fp.fingerprint === data.fingerprint &&
              fp.projectId === data.projectId &&
              fp.closedAt === null
          )
        )
          throw new Error('unique violation')
        fingerprints.push({ ...data, closedAt: null })
      }),
      update: vi.fn(async ({ where, data }: any) => {
        Object.assign(fingerprints.find((fp) => fp.id === where.id)!, data)
      }),
    },
    comment: {
      findFirst: vi.fn(async ({ where }: any) =>
        comments.find(
          (comment) =>
            comment.issueId === where.issueId &&
            comment.actorId === where.actorId &&
            comment.body.startsWith(where.body.startsWith)
        ) ?? null
      ),
      create: vi.fn(async ({ data }: any) => {
        comments.push(data)
      }),
    },
    execution: {
      findFirst: vi.fn(async ({ where }: any) => {
        const execution = executions.get(where.id)
        return execution ? { parentExecutionId: execution.parentExecutionId } : null
      }),
    },
    tenant: { findUnique: vi.fn(async () => ({ organizationId: 'org_1' })) },
  }
  return {
    claims,
    fingerprints,
    comments,
    tx: tx as any,
    addExecution(id: string) {
      executions.set(id, {
        id,
        status: 'running',
        finishedAt: null,
        sessionOutcome: null,
        parentExecutionId: null,
      })
    },
    serialized<T>(work: () => Promise<T>): Promise<T> {
      const run = tail.then(work, work)
      tail = run.catch(() => undefined)
      return run
    },
  }
}

const request = (n: number, patch: Partial<DefectClaimRequest> = {}): DefectClaimRequest => ({
  organizationId: 'org_1',
  tenantId: 't_1',
  projectId: 'p_1',
  fingerprint: { hash: 'df1:aaaaaaaaaaaa', normalized: 'org/repo | apps/api | ts2345 | tsc' },
  title: 'TS2345 in apps/api',
  evidence: `session ${n} saw it`,
  create: { state: { id: 'wfs_todo', key: 'todo' }, type: { id: 'wit_1', key: 'issue' } },
  runId: `run_${n}`,
  executionId: `ex_${n}`,
  machineId: `m_${n}`,
  timestamp: 1000n + BigInt(n),
  ...patch,
})

beforeEach(() => {
  world.issues.length = 0
  world.created = 0
})

describe('claimOrCreateDefect', () => {
  it('creates the Issue with the fingerprint and claims it when none is open', async () => {
    const store = createStore()
    store.addExecution('ex_1')
    const result = await claimOrCreateDefect(store.tx, request(1))
    expect(result).toMatchObject({ outcome: 'created', issue: { identifier: 'PROJ-1' } })
    expect(store.fingerprints).toHaveLength(1)
    expect(store.fingerprints[0]).toMatchObject({
      fingerprint: 'df1:aaaaaaaaaaaa',
      normalized: 'org/repo | apps/api | ts2345 | tsc',
    })
    expect(store.claims).toHaveLength(1)
  })

  it('claims an existing open Issue with that fingerprint instead of creating one', async () => {
    const store = createStore()
    store.addExecution('ex_1')
    store.addExecution('ex_2')
    await claimOrCreateDefect(store.tx, request(1))
    store.claims[0]!.releasedAt = 1500n
    const second = await claimOrCreateDefect(store.tx, request(2))
    expect(second).toMatchObject({ outcome: 'claimed', issue: { identifier: 'PROJ-1' } })
    expect(world.created).toBe(1)
  })

  it('refuses ISSUE_CLAIMED with the Issue and holder and keeps the loser evidence as one comment', async () => {
    const store = createStore()
    store.addExecution('ex_1')
    store.addExecution('ex_2')
    await claimOrCreateDefect(store.tx, request(1))
    const first = await claimOrCreateDefect(store.tx, request(2))
    const again = await claimOrCreateDefect(store.tx, request(2, { evidence: 'same caller again' }))
    expect(first).toMatchObject({ outcome: 'refused', issue: { identifier: 'PROJ-1' } })
    const error = (first as { error: ClaimRefusedError }).error
    expect(error.code).toBe('ISSUE_CLAIMED')
    expect(error.options.details).toMatchObject({ holder: { sessionId: 'ex_1' } })
    expect(again.outcome).toBe('refused')
    expect(store.comments).toHaveLength(1)
    expect(store.comments[0]!.body).toBe('Also seen (df1:aaaaaaaaaaaa): session 2 saw it')
  })

  it('lets a loser join the claim', async () => {
    const store = createStore()
    store.addExecution('ex_1')
    store.addExecution('ex_2')
    await claimOrCreateDefect(store.tx, request(1))
    const joined = await claimOrCreateDefect(store.tx, request(2, { join: true }))
    expect(joined.outcome).toBe('claimed')
    expect(store.claims).toHaveLength(2)
    expect(store.comments).toHaveLength(0)
  })

  it('frees the fingerprint when its Issue closes, so a recurrence gets a new Issue', async () => {
    const store = createStore()
    store.addExecution('ex_1')
    store.addExecution('ex_2')
    await claimOrCreateDefect(store.tx, request(1))
    world.issues[0]!.completedAt = 1200n
    store.claims[0]!.releasedAt = 1300n
    const recurrence = await claimOrCreateDefect(store.tx, request(2))
    expect(recurrence).toMatchObject({ outcome: 'created', issue: { identifier: 'PROJ-2' } })
    expect(store.fingerprints.map((fp) => fp.closedAt !== null)).toEqual([true, false])
  })

  it('creates exactly one Issue and one claim for 10 parallel calls; 9 get ISSUE_CLAIMED', async () => {
    const store = createStore()
    for (let n = 1; n <= 10; n += 1) store.addExecution(`ex_${n}`)
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, index) =>
        store.serialized(() => claimOrCreateDefect(store.tx, request(index + 1)))
      )
    )
    expect(world.created).toBe(1)
    expect(store.claims).toHaveLength(1)
    expect(store.fingerprints).toHaveLength(1)
    expect(results.filter((r) => r.outcome === 'created')).toHaveLength(1)
    const refused = results.filter((r) => r.outcome === 'refused')
    expect(refused).toHaveLength(9)
    for (const result of refused)
      expect((result as { error: ClaimRefusedError }).error.code).toBe('ISSUE_CLAIMED')
    expect(store.comments).toHaveLength(9)
  })

  it('lets one Issue carry several fingerprints', async () => {
    const store = createStore()
    store.addExecution('ex_1')
    await claimOrCreateDefect(store.tx, request(1))
    store.fingerprints.push({
      id: 'ifp_2',
      tenantId: 't_1',
      projectId: 'p_1',
      issueId: world.issues[0]!.id,
      fingerprint: 'df1:bbbbbbbbbbbb',
      closedAt: null,
    })
    store.addExecution('ex_2')
    const result = await claimOrCreateDefect(
      store.tx,
      request(2, { fingerprint: { hash: 'df1:bbbbbbbbbbbb', normalized: 'x' } })
    )
    expect(result).toMatchObject({ outcome: 'refused', issue: { identifier: 'PROJ-1' } })
    expect(world.created).toBe(1)
  })
})
