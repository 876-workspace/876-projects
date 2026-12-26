import { LIVE_SIZES, type LiveAgentRecord } from '@876/projects/contracts'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { disconnectDb, prisma } from '../../../db/index.js'
import { withDatabaseQueryCount } from '../../../db/query-count.js'
import { createIssueFixture } from '../../../test/issue-fixture.js'
import {
  listAgentsSchema,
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
  const agents: LiveAgentRecord[] = []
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

const countsOf = (agents: readonly LiveAgentRecord[]) => {
  const counts = { queued: 0, running: 0, finished: 0, failed: 0, total: 0 }
  for (const agent of agents) {
    counts[agent.state]++
    counts.total++
  }
  return counts
}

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
