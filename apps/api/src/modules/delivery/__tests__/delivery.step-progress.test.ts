/* eslint-disable @typescript-eslint/no-explicit-any -- the in-memory rows and filters are untyped by design */
import { beforeEach, describe, expect, it, vi } from 'vitest'

/** A small in-memory database for the rows that decide a Run step's status. */
const db = vi.hoisted(() => {
  type Row = Record<string, any>
  const tables: Record<
    | 'run'
    | 'runStep'
    | 'brief'
    | 'execution'
    | 'issue'
    | 'planPhaseIssue'
    | 'deliveryEvent',
    Row[]
  > = {
    run: [],
    runStep: [],
    brief: [],
    execution: [],
    issue: [],
    planPhaseIssue: [],
    deliveryEvent: [],
  }

  const matches = (row: Row, where: Row): boolean =>
    Object.entries(where).every(([key, condition]: [string, any]) => {
      if (condition === undefined) return true
      if (key === 'OR') return condition.some((item: Row) => matches(row, item))
      const value = row[key] ?? null
      if (condition === null || typeof condition !== 'object')
        return value === condition
      if ('in' in condition) return condition.in.includes(value)
      if ('notIn' in condition) return !condition.notIn.includes(value)
      if ('not' in condition) return value !== condition.not
      throw new Error(`Unsupported filter on ${key}`)
    })

  const withRun = (row: Row) => ({
    ...row,
    run: tables.run.find((run) => run.id === row.runId),
  })

  const table = (rows: Row[], shape = (row: Row) => ({ ...row })) => ({
    findFirst: vi.fn(async ({ where }: Row) => {
      const row = rows.find((item) => matches(item, where))
      return row ? shape(row) : null
    }),
    findMany: vi.fn(async ({ where }: Row) =>
      rows.filter((item) => matches(item, where)).map(shape)
    ),
    count: vi.fn(
      async ({ where }: Row) =>
        rows.filter((item) => matches(item, where)).length
    ),
    update: vi.fn(async ({ where, data }: Row) => {
      const row = rows.find((item) => matches(item, where))!
      Object.assign(row, data)
      return { ...row }
    }),
    create: vi.fn(async ({ data }: Row) => {
      rows.push(data)
      return data
    }),
  })

  const client = {
    run: table(tables.run),
    runStep: table(tables.runStep, withRun),
    brief: table(tables.brief),
    execution: table(tables.execution),
    issue: table(tables.issue),
    planPhaseIssue: table(tables.planPhaseIssue),
    deliveryEvent: table(tables.deliveryEvent),
    decision: { findMany: vi.fn(async () => []) },
    decisionReference: { findMany: vi.fn(async () => []) },
    $transaction: vi.fn(async (run: (tx: unknown) => unknown) => run(client)),
  }
  return { client, tables }
})

const links = vi.hoisted(() => ({
  listPullRequestIssueLinks: vi.fn(),
  appendDevelopmentEvents: vi.fn(),
  withoutDeliveredEvents: vi.fn(),
}))

vi.mock('../../../db/index.js', () => ({ prisma: db.client }))
vi.mock('../../tenants/index.js', () => ({
  resolveOrganizationId: vi.fn(async () => 'org_1'),
}))
vi.mock('../../development-links/development-links.repository.js', () => links)

const cascade = await import('../delivery.status-cascade.js')
const { emitPullRequestTriggers } =
  await import('../../development-links/development-links.webhook.js')

const TENANT = 'tenant'

function seedStep(id: string, status: string, extra: object = {}) {
  db.tables.runStep.push({
    id,
    tenantId: TENANT,
    runId: 'run',
    status,
    sourceRef: null,
    startedAt: null,
    finishedAt: null,
    ...extra,
  })
}

function seedPhaseIssue(phaseId: string, issueId: string, category: string) {
  db.tables.planPhaseIssue.push({ tenantId: TENANT, phaseId, issueId })
  if (!db.tables.issue.some((issue) => issue.id === issueId))
    db.tables.issue.push({
      id: issueId,
      tenantId: TENANT,
      deletedAt: null,
      workflowState: { category },
    })
}

function seedWorker(stepId: string, id = 'worker') {
  db.tables.brief.push({
    id: `brief-${id}`,
    tenantId: TENANT,
    runId: 'run',
    stepId,
    phaseId: null,
    key: id,
    status: 'running',
  })
  db.tables.execution.push({
    id,
    tenantId: TENANT,
    runId: 'run',
    briefId: `brief-${id}`,
    parentExecutionId: null,
  })
}

const step = (id: string) => db.tables.runStep.find((row) => row.id === id)!
const run = () => db.tables.run[0]!

beforeEach(() => {
  for (const rows of Object.values(db.tables)) rows.length = 0
  db.tables.run.push({
    id: 'run',
    tenantId: TENANT,
    projectId: 'prj',
    issueId: 'run-issue',
    status: 'implementing',
  })
  links.listPullRequestIssueLinks.mockReset()
  links.withoutDeliveredEvents.mockImplementation(
    async (_t: string, _d: string, events: unknown[]) => events
  )
})

describe('a step runs when a worker starts', () => {
  // A second worker on the Run, so implementation has already started.
  beforeEach(() => seedWorker('other-step', 'first'))

  it.each(['planned', 'ready'])(
    'moves a %s step to running',
    async (status) => {
      seedStep('step', status)
      seedWorker('step')

      await cascade.cascadeBriefExecutionBound(TENANT, 'run', 'worker')

      expect(step('step')).toMatchObject({ status: 'running' })
      expect(step('step').startedAt).not.toBeNull()
      expect(db.tables.deliveryEvent).toContainEqual(
        expect.objectContaining({
          eventType: 'step.status-changed',
          stepId: 'step',
          executionId: 'worker',
          metadata: { fromStatus: status, toStatus: 'running' },
        })
      )
    }
  )

  it('moves the step while the Run is being verified', async () => {
    run().status = 'verifying'
    seedStep('step', 'planned')
    seedWorker('step')
    await cascade.cascadeBriefExecutionBound(TENANT, 'run', 'worker')
    expect(step('step').status).toBe('running')
  })

  it.each(['held', 'blocked', 'completed', 'canceled'])(
    'leaves a %s step as it is',
    async (status) => {
      seedStep('step', status)
      seedWorker('step')
      await cascade.cascadeBriefExecutionBound(TENANT, 'run', 'worker')
      expect(step('step').status).toBe(status)
    }
  )
})

describe('a step runs when its pull request opens', () => {
  const pullRequest = {
    id: 'cpr',
    number: 8,
    url: 'https://github.com/876/repo/pull/8',
    draft: false,
    baseBranch: 'main',
    headBranch: 'feature',
  }
  const emit = (tier: string | null, trigger = 'opened') => {
    links.listPullRequestIssueLinks.mockResolvedValue([
      {
        id: 'link',
        tier,
        workItemId: 'phase-issue',
        workItem: { projectId: 'prj', teamId: null },
      },
    ])
    return emitPullRequestTriggers(
      { tenantId: TENANT, repositoryId: 'repo' },
      pullRequest,
      [`development.pull-request.${trigger}` as never]
    )
  }

  beforeEach(() => {
    seedStep('step', 'planned', { sourceRef: 'phase' })
    seedPhaseIssue('phase', 'phase-issue', 'started')
  })

  it.each(['closing', 'non-closing', null])(
    'moves the step of a phase Issue linked as %s to running',
    async (tier) => {
      await emit(tier)
      expect(step('step').status).toBe('running')
    }
  )

  it('ignores a pull request that only relates to the Issue', async () => {
    await emit('relation')
    expect(step('step').status).toBe('planned')
  })

  it('ignores triggers other than opened', async () => {
    await emit('closing', 'checks-passed')
    expect(step('step').status).toBe('planned')
  })
})

describe('a step completes when its phase Issue is Done', () => {
  const complete = (issueId = 'phase-issue') =>
    cascade.cascadePhaseIssueCompleted(TENANT, issueId)

  it.each(['planned', 'ready', 'running', 'blocked'])(
    'completes a %s step',
    async (status) => {
      seedStep('step', status, { sourceRef: 'phase' })
      seedPhaseIssue('phase', 'phase-issue', 'completed')

      await complete()

      expect(step('step')).toMatchObject({ status: 'completed' })
      expect(step('step').finishedAt).not.toBeNull()
    }
  )

  it('finds the step through a Brief of the phase', async () => {
    seedStep('step', 'running')
    db.tables.brief.push({
      id: 'brief',
      tenantId: TENANT,
      stepId: 'step',
      phaseId: 'phase',
    })
    seedPhaseIssue('phase', 'phase-issue', 'completed')
    await complete()
    expect(step('step').status).toBe('completed')
  })

  it('waits for every Issue of the phase', async () => {
    seedStep('step', 'running', { sourceRef: 'phase' })
    seedPhaseIssue('phase', 'phase-issue', 'completed')
    seedPhaseIssue('phase', 'second-issue', 'started')
    await complete()
    expect(step('step').status).toBe('running')
  })

  it.each(['held', 'canceled'])('leaves a %s step as it is', async (status) => {
    seedStep('step', status, { sourceRef: 'phase' })
    seedPhaseIssue('phase', 'phase-issue', 'completed')
    await complete()
    expect(step('step').status).toBe(status)
  })

  it.each(['failed', 'canceled'])(
    'leaves the steps of a %s Run as they are',
    async (status) => {
      run().status = status
      seedStep('step', 'running', { sourceRef: 'phase' })
      seedPhaseIssue('phase', 'phase-issue', 'completed')
      await complete()
      expect(step('step').status).toBe('running')
    }
  )
})
