import { describe, expect, it, vi } from 'vitest'

import { checkAndExtendPath, claimsVersion } from './issue-claim.pathcheck.js'
import {
  releaseUncommittedEarly,
  reportUncommitted,
} from './issue-claim.uncommitted.js'

type Row = Record<string, any>
const REPO = 'github.com/acme/repo'

function createStore() {
  const claims: Row[] = []
  const work: Row[] = []
  const executions = new Map<string, Row>()
  const machines = new Map<string, Row>()
  const links: Row[] = []
  const events: Row[] = []
  let tail: Promise<unknown> = Promise.resolve()
  const live = (claim: Row) => {
    const execution = executions.get(claim.executionId)!
    return claim.releasedAt === null && execution.status === 'running'
  }
  const claimMatches = (claim: Row, where: Row) => {
    if (where.repository && claim.repository !== where.repository) return false
    if (where.executionId && claim.executionId !== where.executionId) return false
    if (where.projectId?.in && !where.projectId.in.includes(claim.projectId)) return false
    if (where.releasedAt === null && !live(claim)) return false
    return true
  }
  const tx: any = {
    $executeRaw: vi.fn(async () => 1),
    execution: {
      findFirst: vi.fn(async ({ where }: any) => executions.get(where.id) ?? null),
    },
    issueClaim: {
      findMany: vi.fn(async ({ where }: any) =>
        claims
          .filter((claim) => claimMatches(claim, where))
          .map((claim) => ({
            ...claim,
            issue: { identifier: claim.issueIdentifier },
            execution: executions.get(claim.executionId),
          }))
      ),
      findFirst: vi.fn(async ({ where }: any) =>
        claims.find((claim) => claimMatches(claim, where)) ?? null
      ),
      update: vi.fn(async ({ where, data }: any) => {
        Object.assign(claims.find((claim) => claim.id === where.id)!, data)
      }),
      aggregate: vi.fn(async () => ({
        _count: { _all: claims.length },
        _max: { updatedAt: 9n },
      })),
    },
    projectRepository: {
      findMany: vi.fn(async ({ where }: any) =>
        links
          .filter((link) => where.projectId.in.includes(link.projectId))
          .map((link) => ({ repository: { url: link.url } }))
      ),
    },
    uncommittedWork: {
      findMany: vi.fn(async ({ where }: any) =>
        work
          .filter((row) => !where.repository || row.repository === where.repository)
          .map((row) => ({ ...row, machine: machines.get(row.machineId) }))
      ),
      findFirst: vi.fn(async ({ where }: any) => work.find((row) => row.id === where.id) ?? null),
      deleteMany: vi.fn(async ({ where }: any) => {
        const keep = where.checkout.notIn as string[]
        const before = work.length
        for (let i = work.length - 1; i >= 0; i -= 1)
          if (work[i]!.machineId === where.machineId && !keep.includes(work[i]!.checkout))
            work.splice(i, 1)
        return { count: before - work.length }
      }),
      upsert: vi.fn(async ({ where, create, update }: any) => {
        const key = where.tenantId_machineId_checkout
        const found = work.find(
          (row) => row.machineId === key.machineId && row.checkout === key.checkout
        )
        if (found) Object.assign(found, update)
        else work.push({ ...create })
      }),
      delete: vi.fn(async ({ where }: any) => {
        work.splice(work.findIndex((row) => row.id === where.id), 1)
      }),
      aggregate: vi.fn(async () => ({ _count: { _all: work.length }, _max: { reportedAt: 5n } })),
    },
    issueEvent: { create: vi.fn(async ({ data }: any) => { events.push(data) }) },
  }
  return {
    claims,
    work,
    events,
    tx,
    machines,
    links,
    addExecution(id: string, parent: string | null = null) {
      executions.set(id, { id, runId: `run_${id}`, parentExecutionId: parent, status: 'running', harnessKey: 'codex', lastServerActivityAt: null })
    },
    addClaim(patch: Row) {
      claims.push({
        id: `iclm_${claims.length + 1}`,
        tenantId: 't_1',
        projectId: 'p_1',
        issueId: 'i_1',
        issueIdentifier: 'PROJ-1',
        runId: `run_${patch.executionId}`,
        harnessKey: 'codex',
        accountLabel: null,
        machineId: null,
        ownerUserId: null,
        ownerName: null,
        repository: REPO,
        branch: 'main',
        scopePaths: [],
        startedAt: 1000n,
        lastHeartbeatAt: 1000n,
        releasedAt: null,
        ...patch,
      })
    },
    serialized<T>(work: () => Promise<T>): Promise<T> {
      const run = tail.then(work, work)
      tail = run.catch(() => undefined)
      return run
    },
  }
}

const check = (
  tx: any,
  executionId: string,
  patch: Record<string, unknown> = {}
) =>
  checkAndExtendPath(tx, {
    tenantId: 't_1',
    repository: 'git@github.com:Acme/repo.git',
    branch: 'main',
    path: 'apps/api/src/a.ts',
    executionId,
    userId: `user_${executionId}`,
    timestamp: 2000n,
    ...patch,
  } as never)

describe('checkAndExtendPath', () => {
  it('has exactly one of two sessions on two machines win an extend of the same path', async () => {
    const store = createStore()
    store.addExecution('ex_a')
    store.addExecution('ex_b')
    store.addClaim({ executionId: 'ex_a', machineId: 'hz-main', ownerUserId: 'user_ex_a', ownerName: 'Ann' })
    store.addClaim({ executionId: 'ex_b', machineId: 'foxy-boxy', ownerUserId: 'user_ex_b', ownerName: 'Bea' })
    const [a, b] = await Promise.all([
      store.serialized(() => check(store.tx, 'ex_a', { machineId: 'hz-main' })),
      store.serialized(() => check(store.tx, 'ex_b', { machineId: 'foxy-boxy' })),
    ])
    expect([a.decision, b.decision].sort()).toEqual(['block', 'extend'])
    const holders = store.claims.filter((claim) => claim.scopePaths.includes('apps/api/src/a.ts'))
    expect(holders).toHaveLength(1)
  })

  it('answers a repeat edit of an extended path with allow and no second write', async () => {
    const store = createStore()
    store.addExecution('ex_a')
    store.addClaim({ executionId: 'ex_a' })
    expect((await check(store.tx, 'ex_a')).decision).toBe('extend')
    store.tx.issueClaim.update.mockClear()
    expect((await check(store.tx, 'ex_a')).decision).toBe('allow')
    expect(store.tx.issueClaim.update).not.toHaveBeenCalled()
  })

  it('shows a second user in the organization the claim, but not account or machine', async () => {
    const store = createStore()
    store.addExecution('ex_a')
    store.addExecution('ex_b')
    store.addClaim({
      executionId: 'ex_a',
      machineId: 'hz-main',
      accountLabel: 'claude-2',
      ownerUserId: 'user_ex_a',
      ownerName: 'Ann',
      scopePaths: ['apps/api/**'],
    })
    store.addClaim({ executionId: 'ex_b', ownerUserId: 'user_ex_b' })
    const verdict = await check(store.tx, 'ex_b')
    expect(verdict.decision).toBe('block')
    expect(verdict.holder).toMatchObject({ issue: 'PROJ-1', holder: 'Ann', branch: 'main' })
    expect(JSON.stringify(verdict)).not.toContain('hz-main')
    expect(JSON.stringify(verdict)).not.toContain('claude-2')
    // The holder sees their own details.
    const own = await check(store.tx, 'ex_b', { userId: 'user_ex_a' })
    expect(own.holder).toMatchObject({ machine: 'hz-main', account: 'claude-2' })
  })

  it('shows a user outside the Project nothing', async () => {
    const store = createStore()
    store.addExecution('ex_a')
    store.addExecution('ex_out')
    store.addClaim({ executionId: 'ex_a', ownerUserId: 'user_ex_a', ownerName: 'Ann', scopePaths: ['apps/api/**'] })
    store.work.push({ id: 'uncw_1', tenantId: 't_1', machineId: 'm1', checkout: 'c1', repository: REPO, branch: 'main', executionId: null, paths: ['apps/api/**'], reportedAt: 1900n })
    store.machines.set('m1', { label: 'm1', facts: null, lastHeartbeatAt: 1990n })
    store.links.push({ projectId: 'p_other', url: 'https://github.com/acme/other.git' })
    const verdict = await check(store.tx, 'ex_out', { readableProjectIds: new Set(['p_other']) })
    expect(verdict.decision).toBe('allow')
    expect(verdict.holder).toBeNull()
    expect(verdict.warnings).toEqual([])
    // A reader of a Project linked to the repository sees both.
    store.links.push({ projectId: 'p_1', url: 'https://github.com/Acme/repo' })
    const reader = await check(store.tx, 'ex_out', { readableProjectIds: new Set(['p_1']) })
    expect(reader.decision).toBe('block')
  })

  it('blocks on the same branch and only warns on a different one', async () => {
    const store = createStore()
    store.addExecution('ex_a')
    store.addExecution('ex_b')
    store.addClaim({ executionId: 'ex_a', ownerName: 'Ann', branch: 'feature/x', scopePaths: ['apps/api/**'] })
    store.addClaim({ executionId: 'ex_b' })
    const other = await check(store.tx, 'ex_b')
    expect(other.decision).toBe('extend')
    expect(other.warnings).toHaveLength(1)
    expect((await check(store.tx, 'ex_b', { branch: 'feature/x', path: 'apps/api/src/b.ts' })).decision).toBe('block')
  })

  it('downgrades an offline machine uncommitted claim to a warning after 24 hours', async () => {
    const store = createStore()
    store.addExecution('ex_b')
    store.addClaim({ executionId: 'ex_b' })
    store.machines.set('m1', { label: 'laptop', facts: { private: true }, lastHeartbeatAt: 2000n - 3600n })
    store.work.push({ id: 'uncw_1', tenantId: 't_1', machineId: 'm1', checkout: 'c1', repository: REPO, branch: 'main', executionId: null, paths: ['apps/api/**'], reportedAt: 1000n })
    const within = await check(store.tx, 'ex_b')
    expect(within.decision).toBe('block')
    expect(within.line).toContain('last seen 60m ago')
    expect(within.line).toContain('private machine')
    expect(within.holder?.holder).toBe('unattributed')
    store.machines.get('m1')!.lastHeartbeatAt = 2000n - 25n * 3600n
    const stale = await check(store.tx, 'ex_b', { timestamp: 2000n })
    expect(stale.decision).toBe('extend')
    expect(stale.warnings).toHaveLength(1)
  })

  it('takes the repository-branch lock before reading', async () => {
    const store = createStore()
    store.addExecution('ex_a')
    await check(store.tx, 'ex_a')
    expect(store.tx.$executeRaw).toHaveBeenCalledOnce()
  })
})

describe('reportUncommitted', () => {
  const report = (store: ReturnType<typeof createStore>, checkouts: any[], registered: (string | null)[] = ['https://github.com/acme/repo.git']) =>
    reportUncommitted(store.tx, {
      tenantId: 't_1',
      machineId: 'm1',
      checkouts,
      registeredRepositories: registered,
      timestamp: 3000n,
    })

  it('keeps registered repositories only, attributes to the session, and stores paths', async () => {
    const store = createStore()
    const result = await report(store, [
      { checkout: 'c1', repository: 'git@github.com:acme/repo.git', branch: 'main', executionId: 'ex_a', paths: ['a.ts', 'b/c.ts'] },
      { checkout: 'c2', repository: 'https://github.com/acme/private.git', branch: 'main', paths: ['x.ts'] },
      { checkout: 'c3', repository: 'https://github.com/acme/repo', branch: 'main', paths: [] },
    ])
    expect(result.kept).toBe(1)
    expect(store.work).toHaveLength(1)
    expect(store.work[0]).toMatchObject({ repository: REPO, executionId: 'ex_a', paths: ['a.ts', 'b/c.ts'], reportedAt: 3000n })
    // No attribution is stored as unattributed (null).
    await report(store, [{ checkout: 'c1', repository: REPO, branch: 'main', paths: ['a.ts'] }])
    expect(store.work[0]!.executionId).toBeNull()
  })

  it('drops checkouts that became clean or left the report', async () => {
    const store = createStore()
    await report(store, [{ checkout: 'c1', repository: REPO, branch: 'main', paths: ['a.ts'] }])
    const result = await report(store, [])
    expect(result.dropped).toBe(1)
    expect(store.work).toHaveLength(0)
  })
})

describe('releaseUncommittedEarly', () => {
  const seed = () => {
    const store = createStore()
    store.work.push({ id: 'uncw_1', tenantId: 't_1', machineId: 'm1', checkout: 'c1', repository: REPO, branch: 'main', executionId: 'ex_a', paths: ['a.ts'], reportedAt: 1000n })
    store.addExecution('ex_a')
    store.addClaim({ executionId: 'ex_a', ownerUserId: 'user_a' })
    return store
  }
  const release = (store: ReturnType<typeof createStore>, actor: Record<string, unknown>) =>
    releaseUncommittedEarly(store.tx, { tenantId: 't_1', uncommittedId: 'uncw_1', timestamp: 4000n, actorUserId: null, actorIsProjectAdmin: false, ...actor })

  it('lets the owner release and records it on the Issue', async () => {
    const store = seed()
    expect(await release(store, { actorUserId: 'user_a' })).toEqual({ released: true, issueId: 'i_1' })
    expect(store.work).toHaveLength(0)
    expect(store.events[0]).toMatchObject({ issueId: 'i_1', type: 'claim_released_early', actorUserId: 'user_a' })
  })
  it('lets a project admin release, and refuses anyone else', async () => {
    const forbidden = seed()
    expect(await release(forbidden, { actorUserId: 'user_z' })).toEqual({ released: false, reason: 'forbidden' })
    expect(forbidden.work).toHaveLength(1)
    const admin = seed()
    expect((await release(admin, { actorUserId: 'user_z', actorIsProjectAdmin: true })).released).toBe(true)
  })
})

describe('claimsVersion', () => {
  it('changes when claims or uncommitted work change', async () => {
    const store = createStore()
    store.addExecution('ex_a')
    const before = await claimsVersion(store.tx, 't_1')
    store.addClaim({ executionId: 'ex_a' })
    expect(await claimsVersion(store.tx, 't_1')).not.toBe(before)
  })
})
