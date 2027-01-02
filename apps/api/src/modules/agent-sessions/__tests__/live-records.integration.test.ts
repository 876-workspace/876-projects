import {
  LIVE_SIZES,
  type LiveAgent,
  type LiveDeleted,
  type LiveOrchestrator,
} from '@876/projects/contracts'
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import { disconnectDb, prisma } from '../../../db/index.js'
import { withDatabaseQueryCount } from '../../../db/query-count.js'
import { createIssueFixture } from '../../../test/issue-fixture.js'
import { liveCursor } from '../live-record.mapper.js'
import * as repository from '../live-record.repository.js'
import {
  listAgentsSchema,
  listChangesSchema,
  listOrchestratorsSchema,
  listTodosSchema,
  retrieveRecordSchema,
} from '../live-record.schemas.js'
import * as service from '../live-record.service.js'

const NOW = Math.floor(Date.now() / 1000)
const admin: service.Viewer = { userId: null, admin: true }

/** An id of real length: the prefix and 32 hex characters. */
const hex = (prefix: string, tenant: string, value: number) =>
  `${prefix}_${tenant}${value.toString(16).padStart(30, '0')}`

type Shape = { finished: number; queued: number; running: number }
const EXAMPLE: Shape = { finished: 20, queued: 10, running: 5 }

/** One tenant with `orchestrators` of the given shape, each on a Run of its own. */
async function fixture(tenant: string, orchestrators: number, shape: Shape) {
  const id = (prefix: string, value: number) => hex(prefix, tenant, value)
  const tenantId = id('prjten', 1)
  const organizationId = id('org', 1)
  const projectId = id('prj', 1)
  const hiddenProjectId = id('prj', 2)
  const at = BigInt(NOW)
  const base = { tenantId, createdAt: at - 9_000n, updatedAt: at }
  await remove(tenantId)
  await prisma.tenant.create({
    data: {
      id: tenantId,
      organizationId,
      createdAt: base.createdAt,
      updatedAt: at,
    },
  })
  await prisma.project.createMany({
    data: [projectId, hiddenProjectId].map((project, index) => ({
      ...base,
      id: project,
      name: `Project ${index}`,
      key: `${tenant.toUpperCase()}${index}`,
      slug: `live-${tenant}-${index}`,
    })),
  })
  await prisma.machine.create({
    data: { ...base, id: id('mach', 1), label: 'machine' },
  })

  let next = 100
  const roots: string[] = []
  /** A session under `parent`; a root when it has none. */
  async function execution(
    runId: string,
    parent: string | null,
    extra: Record<string, unknown> = {},
    executionId = id('agex', next++)
  ) {
    await prisma.execution.create({
      data: {
        ...base,
        id: executionId,
        runId,
        parentExecutionId: parent,
        delegationDepth: parent ? 1 : 0,
        role: parent ? 'implementer' : 'orchestrator',
        status: 'running',
        // 50 characters, and no two alike: a worker drops its parent's title.
        sessionTitle: parent
          ? `Answer the review of the live record requests ${next}`
          : 'Merge the finished My Work and command line work.',
        sessionStage: 'implementing',
        harnessKey: 'claude-code',
        rawModelIdentifier: 'claude-opus-5-6',
        rawReasoningEffort: 'low',
        sessionActivityText: 'Running tests',
        sessionActivityKind: 'running',
        sessionActivitySource: 'tool',
        sessionActivityAt: at - 5n,
        startedAt: at - BigInt(8_000 - (next % 4_000)),
        lastServerActivityAt: at - 5n,
        ...extra,
      },
    })
    await prisma.executionRuntimeBinding.create({
      data: {
        executionId,
        tenantId,
        provider: 'local',
        authority: 'observed',
        machineId: id('mach', 1),
        account: 'claude3',
        runtimeStatus: 'running',
        heartbeatAt: at - 5n,
      },
    })
    return executionId
  }
  async function run(number: number, project: string, issueId: string) {
    const runId = id('imprun', number)
    await prisma.run.create({
      data: {
        ...base,
        id: runId,
        issueId,
        projectId: project,
        number,
        title: `Run ${number}`,
        status: 'implementing',
        targets: [],
      },
    })
    await prisma.brief.create({
      data: {
        ...base,
        id: id('impbrf', number),
        runId,
        key: `brief-${number}`,
        title: 'Read the plan and answer the review of it',
        bodyMarkdown: 'Body',
        scopePaths: [],
        forbiddenPaths: [],
      },
    })
    return runId
  }
  const launch = (
    runId: string,
    parentId: string,
    issueId: string,
    taskId = id('agex', next++),
    state = 'queued'
  ) =>
    prisma.runDispatchItem
      .create({
        data: {
          ...base,
          id: id('rdi', next++),
          runId,
          parentExecutionId: parentId,
          issueId,
          taskId,
          briefId: runId.replace('imprun', 'impbrf'),
          spec: {},
          policy: {},
          state,
          machineId: id('mach', 1),
          reasonCode: 'MACHINE_AT_CAPACITY',
          reasonDetail: 'The machine is full',
        },
      })
      .then(() => taskId)

  const issues: string[] = []
  const runs: string[] = []
  for (let index = 0; index < orchestrators; index++) {
    const issueId = id('iss', index + 1)
    issues.push(issueId)
    const goalId = id('ms', index + 1)
    await prisma.goal.create({
      data: {
        ...base,
        id: goalId,
        projectId,
        key: `goal-${index}`,
        name: 'One data format for the live view',
      },
    })
    await createIssueFixture({
      data: {
        ...base,
        id: issueId,
        goalId,
        projectId,
        number: index + 1,
        identifier: `${tenant.toUpperCase()}0-${index + 1}`,
        title: `Issue ${index}`,
      },
    })
    const runId = await run(index + 1, projectId, issueId)
    runs.push(runId)
    const root = await execution(runId, null)
    roots.push(root)
    await prisma.issueClaim.create({
      data: {
        ...base,
        id: id('iclm', index + 1),
        projectId,
        issueId,
        runId,
        executionId: root,
        scopePaths: [],
        ownerUserId: id('user', 1),
        startedAt: base.createdAt,
        lastHeartbeatAt: at,
      },
    })
    await prisma.runTask.create({
      data: {
        ...base,
        id: id('itask', index + 1),
        projectId,
        issueId,
        title: 'Review the short reads',
        status: 'in-progress',
        position: 0,
        assignedExecutionId: root,
      },
    })
    for (let n = 0; n < shape.running; n++) await execution(runId, root)
    for (let n = 0; n < shape.finished; n++)
      await execution(runId, root, {
        status: 'completed',
        sessionOutcome: 'completed',
        finishedAt: at - BigInt(n * 10),
      })
    for (let n = 0; n < Math.ceil(shape.queued / 2); n++)
      await execution(runId, root, { status: 'queued', startedAt: null })
    for (let n = 0; n < Math.floor(shape.queued / 2); n++)
      await launch(runId, root, issueId)
  }
  return {
    tenantId,
    organizationId,
    projectId,
    hiddenProjectId,
    roots,
    runs,
    issues,
    id,
    execution,
    run,
    launch,
  }
}

async function remove(tenantId: string) {
  await prisma.tenant.deleteMany({ where: { id: tenantId } })
}

type Fixture = Awaited<ReturnType<typeof fixture>>

async function orchestrators(
  of: Fixture,
  query: Record<string, unknown> = {},
  viewer = admin
) {
  const read = await service.listOrchestrators(
    of.organizationId,
    viewer,
    listOrchestratorsSchema.parse(query)
  )
  expect(read.error).toBeNull()
  return read.data!
}

async function agentsPage(
  of: Fixture,
  root: string,
  query: Record<string, unknown> = {},
  viewer = admin
) {
  const read = await service.listAgents(
    of.organizationId,
    root,
    viewer,
    listAgentsSchema.parse(query)
  )
  expect(read.error).toBeNull()
  return read.data!
}

/** Every agent of an orchestrator, page by page. */
async function everyAgent(of: Fixture, root: string, viewer = admin) {
  const agents: LiveAgent[] = []
  for (;;) {
    const page = await agentsPage(
      of,
      root,
      agents.length ? { starting_after: agents.at(-1)!.id } : {},
      viewer
    )
    agents.push(...page.data)
    if (!page.has_more) return agents
  }
}

const countsOf = (agents: readonly LiveAgent[]) => {
  const counts = { queued: 0, running: 0, finished: 0, failed: 0, total: 0 }
  for (const agent of agents) {
    counts[agent.state]++
    counts.total++
  }
  return counts
}

async function changesSince(
  of: Fixture,
  cursor: string,
  query: Record<string, unknown> = {},
  viewer = admin
) {
  const read = await service.listChanges(
    of.organizationId,
    viewer,
    listChangesSchema.parse({ since: cursor, ...query })
  )
  expect(read.error).toBeNull()
  return read.data!
}

/** Sets the server's clock, in Unix seconds, and nothing else. */
function clock(seconds: number) {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(seconds * 1000)
  return BigInt(seconds)
}

/** A list a caller holds, with one answer of `changes` applied. */
function apply<T extends LiveOrchestrator | LiveAgent>(
  held: Map<string, T>,
  changed: readonly (LiveOrchestrator | LiveAgent | LiveDeleted)[],
  object: T['object']
) {
  for (const record of changed) {
    if (record.object !== object) continue
    if ('deleted' in record) held.delete(record.id)
    else held.set(record.id, record as T)
  }
}

const byId = <T extends { id: string }>(records: readonly T[]) =>
  new Map(records.map((record) => [record.id, record]))

const finish = (executionId: string, at: bigint) =>
  prisma.execution.update({
    where: { id: executionId },
    data: {
      status: 'completed',
      sessionOutcome: 'completed',
      finishedAt: at,
      updatedAt: at,
    },
  })

/** The statements one read takes. */
async function statements(work: () => Promise<{ error: unknown }>) {
  return withDatabaseQueryCount(async (count) => {
    expect((await work()).error).toBeNull()
    // COMMIT is recorded a moment after the transaction resolves.
    await new Promise((resolve) => setTimeout(resolve, 20))
    return count.queries
  })
}

// Needs a throwaway database with every migration applied.
describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'live records',
  () => {
    let example: Fixture
    let small: Fixture
    let large: Fixture

    beforeAll(async () => {
      example = await fixture('e0', 6, EXAMPLE)
      small = await fixture('e1', 1, { finished: 5, queued: 2, running: 2 })
      large = await fixture('e2', 1, { finished: 200, queued: 2, running: 2 })
    }, 300_000)

    afterAll(async () => {
      for (const of of [example, small, large])
        if (of) await remove(of.tenantId)
      await disconnectDb()
    }, 60_000)

    it('answers level 1 of the example within its size', async () => {
      const list = await orchestrators(example)

      expect(list.data).toHaveLength(6)
      for (const record of list.data)
        expect(record.agent_counts).toEqual({
          queued: 10,
          running: 5,
          finished: 20,
          failed: 0,
          total: 35,
        })
      const size = JSON.stringify(list).length
      process.stderr.write(`level 1: ${size} characters\n`)
      expect(size).toBeLessThanOrEqual(LIVE_SIZES.orchestratorsOfExample)
    })

    it('pages all 35 agents once, running first, within the size', async () => {
      const root = example.roots[0]!

      const first = await agentsPage(example, root)
      const all = await everyAgent(example, root)

      const size = JSON.stringify(first).length
      process.stderr.write(`level 2: ${size} characters\n`)
      expect(first.data).toHaveLength(20)
      expect(size).toBeLessThanOrEqual(LIVE_SIZES.agentsPage)
      expect(all.map((agent) => agent.state)).toEqual([
        ...Array(5).fill('running'),
        ...Array(10).fill('queued'),
        ...Array(20).fill('finished'),
      ])
      expect(new Set(all.map((agent) => agent.id)).size).toBe(35)
    })

    it('counts at level 1 what level 2 lists', async () => {
      const of = await fixture('e3', 1, { finished: 2, queued: 2, running: 1 })
      const root = of.roots[0]!
      const runId = of.runs[0]!
      const issueId = of.issues[0]!
      const hiddenRun = await of.run(2, of.hiddenProjectId, issueId)
      await of.execution(runId, root, {
        status: 'failed',
        sessionOutcome: 'failed',
        finishedAt: BigInt(NOW),
      })
      // Ended long before the window of level 1.
      await of.execution(runId, root, {
        status: 'completed',
        sessionOutcome: 'completed',
        finishedAt: BigInt(NOW - 500_000),
      })
      const worker = await of.execution(runId, root)
      await of.execution(runId, worker, { delegationDepth: 2 })
      // Two stored parents that form a circle.
      const one = await of.execution(runId, root)
      const two = await of.execution(runId, one)
      await prisma.execution.update({
        where: { id: one },
        data: { parentExecutionId: two },
      })
      // An agent of a hidden Project, with a readable agent and a launch under it.
      const hidden = await of.execution(hiddenRun, root)
      const promoted = await of.execution(runId, hidden)
      await of.launch(runId, hidden, issueId)

      const readable = { ...admin, readable: new Set([of.projectId]) }
      const everything = await everyAgent(of, root)
      const visible = await everyAgent(of, root, readable)
      const [all] = (await orchestrators(of)).data
      const [some] = (await orchestrators(of, {}, readable)).data

      expect(all!.agent_counts).toEqual(countsOf(everything))
      expect(some!.agent_counts).toEqual(countsOf(visible))
      // Regression: PROJ-1792, no worker logos on a closed card.
      const logos = (agents: LiveAgent[]) =>
        agents
          .slice(0, 4)
          .map(({ state, harness, model }) => ({ state, harness, model }))
      expect(all!.agent_preview).toEqual(logos(everything))
      expect(some!.agent_preview).toEqual(logos(visible))
      expect(some!.agent_counts.total).toBe(all!.agent_counts.total - 1)
      expect(visible.map((agent) => agent.id)).toContain(promoted)
      expect(visible.map((agent) => agent.id)).not.toContain(hidden)
      await remove(of.tenantId)
    }, 60_000)

    it('goes on with the running agents after one of them has ended', async () => {
      const of = await fixture('e6', 1, { finished: 1, queued: 0, running: 3 })
      const root = of.roots[0]!
      const running = { 'state[]': ['running' as const] }
      const before = (await agentsPage(of, root, running)).data
      const [first, ...others] = before.map((agent) => agent.id)
      await prisma.execution.update({
        where: { id: first! },
        data: {
          status: 'completed',
          sessionOutcome: 'completed',
          finishedAt: BigInt(NOW),
        },
      })

      const after = await agentsPage(of, root, {
        ...running,
        starting_after: first!,
      })

      expect(others).toHaveLength(2)
      expect(after.data.map((agent) => agent.id)).toEqual(others)
      await remove(of.tenantId)
    }, 60_000)

    it('keeps the id of a queued launch when its Execution begins', async () => {
      const of = await fixture('e4', 1, { finished: 0, queued: 0, running: 0 })
      const root = of.roots[0]!
      const runId = of.runs[0]!
      const id = await of.launch(runId, root, of.issues[0]!)
      const retrieve = () =>
        service.retrieveAgent(
          of.organizationId,
          id,
          admin,
          retrieveRecordSchema.parse({})
        )

      const queued = await retrieve()
      await of.execution(runId, root, {}, id)
      await prisma.runDispatchItem.updateMany({
        where: { tenantId: of.tenantId, taskId: id },
        data: { state: 'running' },
      })
      const running = await retrieve()

      expect(queued.data).toMatchObject({
        id,
        state: 'queued',
        parent: root,
        orchestrator: root,
        started_at: null,
        queue: { reason: 'MACHINE_AT_CAPACITY' },
      })
      expect(running.data).toMatchObject({ id, state: 'running', queue: null })
      expect((await everyAgent(of, root)).map((agent) => agent.id)).toEqual([
        id,
      ])
      await remove(of.tenantId)
    }, 60_000)

    afterEach(() => {
      vi.useRealTimers()
    })

    it('finds a stored time of each table a record is read from', async () => {
      const of = await fixture('f0', 1, { finished: 0, queued: 0, running: 10 })
      const root = of.roots[0]!
      const at = BigInt(NOW + 600)
      const agents = (await everyAgent(of, root)).map((agent) => agent.id)
      const [
        activity,
        finished,
        heartbeat,
        projection,
        todo,
        dispatch,
        claim,
        report,
        otherRun,
        untouched,
      ] = agents as string[]
      const base = { tenantId: of.tenantId, createdAt: 1n, updatedAt: at }
      const issueId = of.issues[0]!
      const runId = of.runs[0]!
      await prisma.execution.update({
        where: { id: activity! },
        data: { lastServerActivityAt: at },
      })
      await prisma.execution.update({
        where: { id: finished! },
        data: { finishedAt: at },
      })
      await prisma.executionRuntimeBinding.update({
        where: { executionId: heartbeat! },
        data: { heartbeatAt: at },
      })
      await prisma.executionRuntimeProjection.create({
        data: {
          executionId: projection!,
          runtimeActivity: 'idle',
          tenantId: of.tenantId,
          updatedAt: at,
        },
      })
      await prisma.runTask.create({
        data: {
          ...base,
          id: of.id('itask', 50),
          projectId: of.projectId,
          issueId,
          title: 'Another todo',
          status: 'pending',
          position: 1,
          assignedExecutionId: todo!,
        },
      })
      await of.launch(runId, root, issueId, dispatch!, 'running')
      await prisma.runDispatchItem.updateMany({
        where: { tenantId: of.tenantId, taskId: dispatch! },
        data: { updatedAt: at },
      })
      await prisma.issueClaim.create({
        data: {
          ...base,
          id: of.id('iclm', 50),
          projectId: of.projectId,
          issueId,
          runId,
          executionId: claim!,
          scopePaths: [],
          startedAt: 1n,
          lastHeartbeatAt: 1n,
          releasedAt: at,
        },
      })
      await prisma.executionReport.create({
        data: {
          ...base,
          id: of.id('rpt', 1),
          executionId: report!,
          sequence: 1,
          kind: 'interim',
          status: 'final',
          title: 'Report',
          summary: 'Done',
          bodyMarkdown: 'Done',
          submittedAt: at,
        },
      })
      const second = await of.run(2, of.projectId, issueId)
      await prisma.execution.update({
        where: { id: otherRun! },
        data: { runId: second },
      })
      await prisma.run.update({
        where: { id: second },
        data: { updatedAt: at },
      })

      const changed = await prisma.$transaction((tx) =>
        repository.changedIds(tx, of.tenantId, [root, ...agents], at)
      )

      expect(changed).not.toContain(untouched)
      expect([...changed].sort()).toEqual(
        [
          activity,
          finished,
          heartbeat,
          projection,
          todo,
          dispatch,
          claim,
          report,
          otherRun,
        ].sort()
      )
      await remove(of.tenantId)
    }, 60_000)

    it('returns a write of the same second as the cursor', async () => {
      const of = await fixture('f1', 1, { finished: 0, queued: 0, running: 1 })
      const root = of.roots[0]!
      const at = clock(NOW + 60)
      const agent = (await everyAgent(of, root))[0]!.id
      const { cursor } = await orchestrators(of)
      expect((await changesSince(of, cursor!)).data).toEqual([])

      await prisma.execution.update({
        where: { id: agent },
        data: { updatedAt: at },
      })
      const next = await changesSince(of, cursor!, { orchestrator: root })

      expect(next.data.map((record) => record.id)).toEqual([root, agent])
      await remove(of.tenantId)
    }, 60_000)

    it('gives new counts when an agent two levels down finishes', async () => {
      const of = await fixture('f2', 1, { finished: 0, queued: 0, running: 1 })
      const root = of.roots[0]!
      const worker = (await everyAgent(of, root))[0]!.id
      const deep = await of.execution(of.runs[0]!, worker, {
        delegationDepth: 2,
      })
      // Ended by a sweep that stored no outcome: finished, not failed.
      const canceled = await of.execution(of.runs[0]!, worker, {
        delegationDepth: 2,
      })
      const at = clock(NOW + 60)
      const { cursor } = await orchestrators(of)

      await finish(deep, at)
      await prisma.execution.update({
        where: { id: canceled },
        data: { status: 'canceled', finishedAt: at, updatedAt: at },
      })
      const changed = await changesSince(of, cursor!)

      expect(changed.data).toMatchObject([
        {
          id: root,
          agent_counts: { running: 1, finished: 2, failed: 0, total: 3 },
        },
      ])
      await remove(of.tenantId)
    }, 60_000)

    it('deletes an ended orchestrator when its last agent finishes', async () => {
      const of = await fixture('f3', 1, { finished: 0, queued: 0, running: 1 })
      const root = of.roots[0]!
      const agent = (await everyAgent(of, root))[0]!.id
      await finish(root, BigInt(NOW))
      const at = clock(NOW + 60)
      const list = await orchestrators(of)
      expect(list.data.map((record) => record.id)).toEqual([root])

      await finish(agent, at)
      const level1 = await changesSince(of, list.cursor!)
      const level2 = await changesSince(of, list.cursor!, {
        orchestrator: root,
      })

      expect(level1.data).toEqual([
        { object: 'live.orchestrator', id: root, deleted: true },
      ])
      // The agent stays a record of its orchestrator.
      expect(level2.data).toMatchObject([
        { id: root },
        { id: agent, state: 'finished' },
      ])
      await remove(of.tenantId)
    }, 60_000)

    it('says nothing of a change in a hidden Project', async () => {
      const of = await fixture('f4', 1, { finished: 0, queued: 0, running: 1 })
      const root = of.roots[0]!
      const hiddenRun = await of.run(2, of.hiddenProjectId, of.issues[0]!)
      const hidden = await of.execution(hiddenRun, root)
      const readable = { ...admin, readable: new Set([of.projectId]) }
      const at = clock(NOW + 60)
      const cursor = liveCursor(NOW + 60)

      await finish(hidden, at)
      await of.launch(
        hiddenRun,
        root,
        of.issues[0]!,
        of.id('agex', 900),
        'canceled'
      )
      await prisma.runDispatchItem.updateMany({
        where: { tenantId: of.tenantId, taskId: of.id('agex', 900) },
        data: { updatedAt: at },
      })

      for (const query of [{}, { orchestrator: root }])
        expect((await changesSince(of, cursor, query, readable)).data).toEqual(
          []
        )
      await remove(of.tenantId)
    }, 60_000)

    it('keeps a first list right through ten steps of changes', async () => {
      const of = await fixture('f5', 2, { finished: 1, queued: 0, running: 2 })
      const [root, second] = of.roots as [string, string]
      const [runId] = of.runs as [string]
      const issueId = of.issues[0]!
      let now = NOW + 60
      clock(now)
      const [one, two] = (await everyAgent(of, root)).map((agent) => agent.id)
      const orchestratorsHeld = byId((await orchestrators(of)).data)
      const first = await agentsPage(of, root)
      const agentsHeld = byId(first.data)
      let level1 = first.cursor!
      let level2 = first.cursor!

      const launched = of.id('agex', 901)
      const cancelled = of.id('agex', 902)
      const stamp = (taskId: string, at: bigint, state: string) =>
        prisma.runDispatchItem.updateMany({
          where: { tenantId: of.tenantId, taskId },
          data: { state, updatedAt: at },
        })
      const steps: ((at: bigint) => Promise<unknown>)[] = [
        async (at) => {
          await of.launch(runId, root, issueId, launched)
          await stamp(launched, at, 'queued')
        },
        async (at) => {
          await of.launch(runId, root, issueId, cancelled)
          await stamp(cancelled, at, 'queued')
        },
        async (at) => {
          await of.execution(
            runId,
            root,
            { startedAt: at, createdAt: at, updatedAt: at },
            launched
          )
          await stamp(launched, at, 'running')
        },
        (at) => stamp(cancelled, at, 'canceled'),
        (at) =>
          prisma.runTask.updateMany({
            where: { tenantId: of.tenantId, assignedExecutionId: root },
            data: { status: 'done', completedAt: at, updatedAt: at },
          }),
        (at) =>
          prisma.execution.update({
            where: { id: one! },
            data: {
              sessionActivityText: 'Reading the answer',
              sessionActivityAt: at,
              lastServerActivityAt: at,
            },
          }),
        (at) => finish(two!, at),
        // Nothing is written for six minutes, so health alone changes.
        async () => clock((now += 360)),
        (at) => finish(second, at),
        async (at) => {
          for (const agent of (await everyAgent(of, second)).map((a) => a.id))
            await finish(agent, at)
        },
      ]
      for (const step of steps) {
        await step(clock((now += 20)))
        clock((now += 10))
        const top = await changesSince(of, level1)
        const under = await changesSince(of, level2, { orchestrator: root })
        apply(orchestratorsHeld, top.data, 'live.orchestrator')
        apply(agentsHeld, under.data, 'live.agent')
        level1 = top.cursor!
        level2 = under.cursor!
      }

      expect(steps).toHaveLength(10)
      expect(orchestratorsHeld).toEqual(byId((await orchestrators(of)).data))
      expect(agentsHeld).toEqual(byId((await agentsPage(of, root)).data))
      expect(agentsHeld.has(cancelled)).toBe(false)
      expect(orchestratorsHeld.has(second)).toBe(false)
      await remove(of.tenantId)
    }, 120_000)

    it('takes the same statements however many agents have finished', async () => {
      const reads = (of: Fixture) => {
        const root = of.roots[0]!
        const org = of.organizationId
        return {
          orchestrators: () =>
            service.listOrchestrators(
              org,
              admin,
              listOrchestratorsSchema.parse({})
            ),
          expanded: () =>
            service.listOrchestrators(
              org,
              admin,
              listOrchestratorsSchema.parse({
                'expand[]': [
                  'data.project',
                  'data.issues',
                  'data.todos',
                  'data.agents.data.brief',
                  'data.agents.data.todos',
                ],
              })
            ),
          orchestrator: () =>
            service.retrieveOrchestrator(
              org,
              root,
              admin,
              retrieveRecordSchema.parse({})
            ),
          agents: () =>
            service.listAgents(org, root, admin, listAgentsSchema.parse({})),
          todos: () =>
            service.listTodos(org, root, admin, listTodosSchema.parse({})),
        }
      }
      const measured: Record<string, [number, number]> = {}
      for (const name of Object.keys(reads(small)) as (keyof ReturnType<
        typeof reads
      >)[])
        measured[name] = [
          await statements(reads(small)[name]),
          await statements(reads(large)[name]),
        ]

      process.stderr.write(`statements: ${JSON.stringify(measured)}\n`)
      for (const [name, [few, many]] of Object.entries(measured))
        expect(many, name).toBe(few)
    }, 60_000)
  }
)
