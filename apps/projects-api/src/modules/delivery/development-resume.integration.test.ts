import { createIssueFixture } from '../../test/issue-fixture.js'
import { randomUUID } from 'node:crypto'
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import { prisma, disconnectDb } from '../../db/index.js'
import { resumeDevelopment } from './development-resume.service.js'
import { upsertIssuePlan } from './delivery.plan-doc-service.js'
import { recordAuthorization } from '../harness-sessions/index.js'
import { setIssueLink } from '../discussions/index.js'
import { developmentResumeResultSchema } from '@876/projects/contracts'

// Attachment transport is intentionally down; all assignment/context/runtime rows use PostgreSQL.
vi.mock('../record-attachments/index.js', () => ({
  list: async () => ({
    data: null,
    error: {
      code: 'projects/record-attachment-unavailable',
      message: 'Fixture outage',
    },
  }),
}))

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'development resume with PostgreSQL',
  () => {
    let tenantId: string,
      org: string,
      projectId: string,
      issueId: string,
      runId: string,
      sessionId: string,
      executionId: string,
      nativeId: string
    const now = () => BigInt(Math.floor(Date.now() / 1000))
    beforeEach(async () => {
      const key = randomUUID()
      tenantId = `prjten_${key}`
      org = `resume-org-${key}`
      projectId = `prj_${key}`
      issueId = `iss_${key}`
      runId = `imprun_${key}`
      sessionId = `hses_${key}`
      executionId = `agex_${key}`
      nativeId = key
      const timestamp = now()
      await prisma.tenant.create({
        data: {
          id: tenantId,
          organizationId: org,
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      })
      await prisma.project.create({
        data: {
          id: projectId,
          tenantId,
          key: 'TRI',
          slug: key,
          name: 'Resume regression',
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      })
      await createIssueFixture({
        data: {
          id: issueId,
          tenantId,
          projectId,
          number: 2,
          identifier: 'TRI-2',
          title: 'Continue existing implementation',
          description: 'Existing implementation specification',
          status: 'in-progress',
          typeKey: 'task',
          priority: 'high',
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      })
      await prisma.harnessSession.create({
        data: {
          id: sessionId,
          tenantId,
          projectId,
          harnessKey: 'codex',
          externalSessionId: nativeId,
          status: 'active',
          metadata: {
            leaseExecutionId: executionId,
            leaseObservedAt: Number(timestamp),
          },
          startedAt: timestamp,
          lastSeenAt: timestamp,
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      })
      await prisma.run.create({
        data: {
          id: runId,
          tenantId,
          projectId,
          issueId,
          number: 1,
          title: 'Existing Run',
          status: 'implementing',
          strategy: 'direct',
          executionPattern: 'direct',
          workingBranch: 'existing-changes',
          targets: [],
          harnessSessionId: sessionId,
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      })
      await prisma.execution.create({
        data: {
          id: executionId,
          tenantId,
          runId,
          harnessSessionId: sessionId,
          harnessKey: 'codex',
          rawModelIdentifier: 'model-old',
          role: 'implementer',
          status: 'running',
          startedAt: timestamp,
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      })
      await authorize(sessionId)
      const plan = await upsertIssuePlan(org, issueId, {
        title: 'Pinned implementation approach',
        bodyMarkdown: 'Continue the modified worktree.',
        status: 'active',
      })
      expect(plan.error).toBeNull()
      await prisma.run.update({
        where: { id: runId },
        data: { planId: plan.data!.id, planRevisionId: plan.data!.revisionId },
      })
    })
    async function authorize(id: string) {
      const authorization = await recordAuthorization(org, id, {
        issueId,
        sourceRef: `fixture:${id}`,
        source: 'user',
        authorizedActions: ['implement'],
        prohibitions: [],
        evidenceQuote: 'Proceed with implementation.',
      })
      expect(authorization.error).toBeNull()
    }
    async function newNative() {
      const id = `${sessionId}_new`
      await prisma.harnessSession.create({
        data: {
          id,
          tenantId,
          projectId,
          harnessKey: 'codex',
          externalSessionId: `${nativeId}_new`,
          status: 'active',
          startedAt: now(),
          lastSeenAt: now(),
          createdAt: now(),
          updatedAt: now(),
        },
      })
      await authorize(id)
      return { harness: 'codex', sessionId: `${nativeId}_new` }
    }
    afterEach(async () => {
      await prisma.run.updateMany({
        where: { tenantId },
        data: { planId: null, planRevisionId: null },
      })
      await prisma.tenant.delete({ where: { id: tenantId } })
    })
    afterAll(disconnectDb)

    it('returns the TRI-2 assignment, pinned Plan, Tasks, Verification and observed runtime in one envelope', async () => {
      const result = await resumeDevelopment(org, {
        ref: 'TRI-2',
        nativeSession: { harness: 'codex', sessionId: nativeId },
      })
      expect(result.error).toBeNull()
      const envelope = developmentResumeResultSchema.parse(result.data)
      expect(envelope).toMatchObject({
        status: 'ready',
        nextAction: 'inspect_repository',
        runtime: {
          executionId,
          reusedExecution: true,
          admission: 'admitted',
          presence: 'live',
        },
      })
      expect(envelope.implementationContext.plan?.data?.bodyMarkdown).toBe(
        'Continue the modified worktree.'
      )
      expect(envelope.implementationContext.tasks?.authoritative).toBe(true)
      expect(envelope.implementationContext.verification?.included).toBe(true)
      expect(envelope.implementationContext.attachments?.authoritative).toBe(
        false
      )
      expect(await prisma.execution.count({ where: { tenantId } })).toBe(1)
    })

    it('creates a durable successor for a new runtime and reuses it on retry', async () => {
      await prisma.execution.update({
        where: { id: executionId },
        data: { status: 'interrupted', finishedAt: now() },
      })
      const nativeSession = await newNative()
      const first = await resumeDevelopment(org, { runId, nativeSession })
      expect(first.error).toBeNull()
      expect(first.data!.runtime).toMatchObject({
        reusedExecution: false,
        predecessorExecutionId: executionId,
      })
      const currentId = first.data!.runtime!.executionId
      const again = await resumeDevelopment(org, { runId, nativeSession })
      expect(again.data!.runtime).toMatchObject({
        executionId: currentId,
        reusedExecution: true,
        predecessorExecutionId: executionId,
      })
      expect(await prisma.execution.count({ where: { tenantId } })).toBe(2)
      expect(
        (
          await prisma.execution.findUniqueOrThrow({
            where: { id: executionId },
          })
        ).status
      ).toBe('interrupted')
    })

    it('allows a changed model under the same native session without rewriting predecessor identity', async () => {
      const result = await resumeDevelopment(org, {
        runId,
        nativeSession: { harness: 'codex', sessionId: nativeId },
        runtime: { rawModelIdentifier: 'model-new' },
      })
      expect(result.error).toBeNull()
      expect(result.data!.runtime).toMatchObject({
        predecessorExecutionId: executionId,
        reusedExecution: false,
      })
      const old = await prisma.execution.findUniqueOrThrow({
        where: { id: executionId },
      })
      expect(old).toMatchObject({
        status: 'interrupted',
        rawModelIdentifier: 'model-old',
      })
      expect(
        await prisma.execution.count({ where: { tenantId, status: 'running' } })
      ).toBe(1)
    })

    it('fences a genuinely different runtime while the predecessor is fresh', async () => {
      const result = await resumeDevelopment(org, {
        runId,
        nativeSession: await newNative(),
      })
      expect(result.data?.code).toBe('projects/resume-runtime-busy')
      expect(
        (
          await prisma.execution.findUniqueOrThrow({
            where: { id: executionId },
          })
        ).status
      ).toBe('running')
    })

    it('returns only explicitly linked Discussions and excludes unrelated project history', async () => {
      for (const suffix of ['linked', 'unrelated'])
        await prisma.discussion.create({
          data: {
            id: `d_${nativeId}_${suffix}`,
            tenantId,
            projectId,
            title: suffix,
            body: `${suffix} decision context`,
            createdAt: now(),
            updatedAt: now(),
          },
        })
      expect(
        (
          await setIssueLink(
            org,
            projectId,
            `d_${nativeId}_linked`,
            issueId,
            true
          )
        ).error
      ).toBeNull()
      const result = await resumeDevelopment(org, {
        runId,
        nativeSession: { harness: 'codex', sessionId: nativeId },
      })
      expect(
        result.data!.implementationContext.discussions?.data?.map(
          (item) => item.title
        )
      ).toEqual(['linked'])
      expect(result.data!.implementationContext.discussions).toMatchObject({
        count: 1,
        truncated: false,
        authoritative: true,
      })
    })
  }
)
