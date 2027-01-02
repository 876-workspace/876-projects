import { randomUUID } from 'node:crypto'
import request from 'supertest'
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import { createApp } from '../../../application.js'
import { disconnectDb, prisma } from '../../../db/index.js'
import { providers, setProvidersForTest } from '../../../providers/index.js'
import { generateId } from '../../../platform/ids.js'
import { createIssueFixture } from '../../../test/issue-fixture.js'
import * as approvalRepository from '../delivery.plan-approval.repository.js'
import * as policyRepository from '../delivery.policy-repository.js'
import { issueDelegationToken } from '../delivery.delegation-service.js'
import { cascadeImplementationStart } from '../delivery.status-cascade.js'

vi.mock('../delivery.plan-approval.repository.js', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('../delivery.plan-approval.repository.js')
    >()
  return { ...actual, listOpenPlanRuns: vi.fn(actual.listOpenPlanRuns) }
})
vi.mock('../delivery.policy-repository.js', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../delivery.policy-repository.js')>()
  return {
    ...actual,
    retrieveDecisionApproval: vi.fn(actual.retrieveDecisionApproval),
  }
})

const OWNER = 'usr_owner'
const GUEST = 'usr_guest'
const PEOPLE = [
  { userId: OWNER, name: ['Ada', 'Owner'], memberType: 'member' as const },
  { userId: GUEST, name: ['Gus', 'Guest'], memberType: 'guest' as const },
]

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'Approval of a Plan',
  () => {
    const app = createApp()
    const at = BigInt(Math.floor(Date.now() / 1000))
    let suffix: string
    let tenantId: string
    let organizationId: string
    let projectId: string
    let planId: string
    let goalId: string
    let runId: string
    let issueId: string
    let orchestrator: string
    let number: number

    const base = () => `/v1/organizations/${organizationId}/delivery`

    beforeEach(async () => {
      suffix = randomUUID().replaceAll('-', '')
      tenantId = `prjten_${suffix}`
      organizationId = `org_${suffix}`
      projectId = `prj_${suffix}`
      planId = `wpg_${suffix}`
      goalId = `ms_${suffix}`
      runId = `imprun_${suffix}`
      issueId = `iss_${suffix}`
      number = 0

      setProvidersForTest({
        identity: {
          ...providers.identity,
          verifySessionToken: async (token: string) => ({
            userId: token,
            organizationId,
            realm: 'enterprise',
          }),
          resolveSessionAccess: async ({ userId }: { userId: string }) => ({
            status: 'ok' as const,
            access: {
              userId,
              organizationId,
              appId: 'projects',
              modules: ['delivery', 'goals', 'projects'],
              permissions: ['projects.view', 'projects.edit'],
              membershipId: `mem_${userId}`,
              organizationRole: 'member',
              memberType: PEOPLE.find((p) => p.userId === userId)!.memberType,
            },
          }),
          loadCoreTeamPeople: async () =>
            PEOPLE.map((person) => ({
              userId: person.userId,
              membershipId: `mem_${person.userId}`,
              status: 'active',
              projectsAccess: true,
              memberType: person.memberType,
              organizationRole: 'member',
              permissions: [],
            })),
          createHostWorkspaceClient: () => ({
            members: {
              list: async () => ({
                data: {
                  data: PEOPLE.map((person) => ({
                    user_id: person.userId,
                    first_name: person.name[0],
                    last_name: person.name[1],
                  })),
                },
                error: null,
              }),
            },
          }),
        },
      } as never)

      await prisma.tenant.create({
        data: { id: tenantId, organizationId, createdAt: at, updatedAt: at },
      })
      await prisma.project.create({
        data: {
          id: projectId,
          tenantId,
          key: 'APP',
          slug: `app-${suffix}`,
          name: 'App',
          createdAt: at,
          updatedAt: at,
        },
      })
      await createIssueFixture({
        data: {
          id: issueId,
          tenantId,
          projectId,
          number: 1,
          identifier: 'APP-1',
          title: 'Deliver',
          status: 'todo',
          typeKey: 'task',
          createdAt: at,
          updatedAt: at,
        },
      })
      await prisma.plan.create({
        data: {
          id: planId,
          tenantId,
          projectId,
          key: 'plan',
          title: 'Plan',
          kind: 'implementation',
          status: 'active',
          createdAt: at,
          updatedAt: at,
        },
      })
      await prisma.goal.create({
        data: {
          id: goalId,
          tenantId,
          projectId,
          key: 'goal',
          name: 'Goal',
          createdAt: at,
          updatedAt: at,
        },
      })
      await prisma.planAssociation.create({
        data: {
          id: `pa_${suffix}`,
          tenantId,
          projectId,
          planId,
          targetType: 'goal',
          targetId: goalId,
          relation: 'plans',
          createdAt: at,
        },
      })
      await prisma.run.create({
        data: {
          id: runId,
          tenantId,
          projectId,
          issueId,
          planId,
          number: 1,
          title: 'Run',
          targets: [],
          status: 'implementing',
          createdByUserId: OWNER,
          createdAt: at,
          updatedAt: at,
        },
      })
      orchestrator = await session({ role: 'orchestrator' })
    })

    afterEach(async () => {
      await prisma.tenant.delete({ where: { id: tenantId } })
      vi.mocked(approvalRepository.listOpenPlanRuns).mockClear()
    })
    afterAll(disconnectDb)

    /** A live session of a person, whose released claim names them too. */
    async function session(
      input: {
        role?: string
        parent?: string
        owner?: string | null
        status?: string
      } = {}
    ) {
      const id = generateId('execution')
      await prisma.execution.create({
        data: {
          id,
          tenantId,
          runId,
          role: input.role ?? 'implementer',
          status: input.status ?? 'running',
          parentExecutionId: input.parent ?? null,
          personUserId: input.owner === undefined ? OWNER : input.owner,
          createdAt: at,
          updatedAt: at,
        },
      })
      const owner = input.owner === undefined ? OWNER : input.owner
      if (owner)
        await prisma.issueClaim.create({
          data: {
            id: generateId('issueClaim'),
            tenantId,
            projectId,
            issueId,
            runId,
            executionId: id,
            ownerUserId: owner,
            scopePaths: [],
            startedAt: at,
            lastHeartbeatAt: at,
            releasedAt: at,
            createdAt: at,
            updatedAt: at,
          },
        })
      return id
    }

    async function decision(
      title: string,
      input: { status?: string; kind?: string; planId?: string | null } = {}
    ) {
      number += 1
      const id = generateId('decision')
      await prisma.decision.create({
        data: {
          id,
          tenantId,
          projectId,
          planId: input.planId === undefined ? planId : input.planId,
          number,
          title,
          kind: input.kind ?? 'decision',
          status: input.status ?? 'proposed',
          bodyMarkdown: 'Body',
          createdAt: BigInt(Math.floor(Date.now() / 1000)),
          updatedAt: at,
        },
      })
      return id
    }

    const statusOf = async (id: string) =>
      (await prisma.decision.findUniqueOrThrow({ where: { id } })).status
    const approvals = () =>
      prisma.deliveryApproval.findMany({
        where: { tenantId },
        orderBy: { id: 'asc' },
      })

    const asPerson = (
      method: 'get' | 'post',
      path: string,
      userId: string = OWNER
    ) =>
      request(app)
        [method](`${base()}${path}`)
        .set('x-876-service-token', 'scoped-test-token')
        .set('x-actor-session-token', userId)
    const asSession = (
      method: 'get' | 'post',
      path: string,
      sessionId: string = orchestrator
    ) =>
      request(app)
        [method](`${base()}${path}`)
        .set('x-876-service-token', 'scoped-test-token')
        .set('x-issue-actor-type', 'agent')
        .set('x-876-agent-session', sessionId)
    const chat = (
      sessionId?: string,
      body: Record<string, unknown> = { statement: 'approved, go' }
    ) => asSession('post', `/plans/${planId}/approvals`, sessionId).send(body)

    it('lets a person who may edit approve a Plan with merges and deploy, and withdraw', async () => {
      const agreed = await decision('Agreed')
      const recorded = await asPerson(
        'post',
        `/plans/${planId}/approvals`
      ).send({ covers: { decisions: true, merges: true, deploy: true } })
      expect(recorded.status).toBe(201)
      expect(recorded.body.data.approval).toMatchObject({
        via: 'web',
        approvedByUserId: OWNER,
        approvedByName: 'Ada Owner',
        recordedByExecutionId: null,
        covers: { decisions: true, merges: true, deploy: true },
      })
      expect(await statusOf(agreed)).toBe('accepted')

      const withdrawn = await asPerson(
        'post',
        `/approvals/${recorded.body.data.approval.id}/withdraw`
      )
      expect(withdrawn.body.data).toMatchObject({
        endReason: 'withdrawn',
        endedByUserId: OWNER,
      })
      expect(await statusOf(agreed)).toBe('accepted')
      const later = await decision('Later')
      expect(await statusOf(later)).toBe('proposed')
    })

    it('refuses a person without the right to edit', async () => {
      const agreed = await decision('Agreed')
      const response = await asPerson(
        'post',
        `/plans/${planId}/approvals`,
        GUEST
      ).send({})
      expect([403, 404]).toContain(response.status)
      expect(await approvals()).toHaveLength(0)
      expect(await statusOf(agreed)).toBe('proposed')
    })

    it('records the chat approval of an orchestrator for the owner of its session, whoever the body names', async () => {
      const agreed = await decision('Agreed')
      const response = await chat(undefined, {
        statement: 'approved, go',
        approvedByUserId: GUEST,
      })
      expect(response.status).toBe(201)
      expect(response.body.data.approval).toMatchObject({
        via: 'chat',
        approvedByUserId: OWNER,
        recordedByExecutionId: orchestrator,
        statement: 'approved, go',
        covers: { decisions: true, merges: false, deploy: false },
      })
      expect(response.body.data.accepted).toMatchObject([
        { id: agreed, revision: 1 },
      ])
      const stored = await prisma.decision.findUniqueOrThrow({
        where: { id: agreed },
      })
      expect(stored).toMatchObject({
        acceptedVia: 'approval',
        approvalId: response.body.data.approval.id,
        acceptedRevision: 1,
        decidedByUserId: OWNER,
      })
    })

    it('records the chat approval of a single agent without a parent', async () => {
      const single = await session()
      expect((await chat(single)).status).toBe(201)
    })

    it.each([
      ['a sub-agent', () => session({ parent: orchestrator })],
      ['an ended session', () => session({ status: 'completed' })],
      ['a session without a known person', () => session({ owner: null })],
      [
        'a session of a person who may not edit',
        () => session({ owner: GUEST }),
      ],
      ['an unknown session', async () => 'agex_unknown'],
    ])('refuses %s', async (_name, make) => {
      const agreed = await decision('Agreed')
      const response = await chat(await make())
      expect([403, 404]).toContain(response.status)
      expect(await approvals()).toHaveLength(0)
      expect(await statusOf(agreed)).toBe('proposed')
    })

    it('refuses a delegated credential, and lets it read in its project', async () => {
      const worker = await session({ parent: orchestrator })
      const token = await issueDelegationToken(organizationId, worker, {})
      const bearer = `Bearer ${token.data!.token}`
      const agreed = await decision('Agreed')

      const write = await request(app)
        .post(`${base()}/plans/${planId}/approvals`)
        .set('authorization', bearer)
        .send({ statement: 'approved, go' })
      expect(write.status).toBe(403)
      const read = await request(app)
        .get(`${base()}/plans/${planId}/approvals`)
        .set('authorization', bearer)
      expect(read.status).toBe(200)
      expect(await approvals()).toHaveLength(0)
      expect(await statusOf(agreed)).toBe('proposed')
    })

    it('lets a service credential without a session read and never record', async () => {
      const service = (method: 'get' | 'post') =>
        request(app)
          [method](`${base()}/plans/${planId}/approvals`)
          .set('x-876-service-token', 'scoped-test-token')
      expect((await service('get')).status).toBe(200)
      expect((await service('post').send({})).status).toBe(403)
    })

    it('lets no session withdraw', async () => {
      await decision('Agreed')
      const recorded = await chat()
      const response = await asSession(
        'post',
        `/approvals/${recorded.body.data.approval.id}/withdraw`
      )
      expect(response.status).toBe(403)
      expect((await approvals())[0]!.endedAt).toBeNull()
    })

    it.each(['merges', 'deploy'])(
      'refuses a chat approval that asks for %s and writes nothing',
      async (extra) => {
        const agreed = await decision('Agreed')
        const response = await chat(undefined, {
          statement: 'approved, go',
          covers: { decisions: true, [extra]: true },
        })
        expect(response.status).toBe(403)
        expect(await approvals()).toHaveLength(0)
        expect(await statusOf(agreed)).toBe('proposed')
      }
    )

    it('refuses words in a chat for a Goal', async () => {
      const response = await asSession(
        'post',
        `/goals/${goalId}/approvals`
      ).send({ statement: 'approved' })
      expect(response.status).toBe(403)
    })

    it('refuses a chat approval when the setting is human or cannot be read, and says where to approve', async () => {
      const agreed = await decision('Agreed')
      vi.mocked(
        policyRepository.retrieveDecisionApproval
      ).mockResolvedValueOnce('human')
      const human = await chat()
      vi.mocked(
        policyRepository.retrieveDecisionApproval
      ).mockRejectedValueOnce(new Error('database away'))
      const unread = await chat()
      for (const response of [human, unread]) {
        expect(response.status).toBe(403)
        expect(response.body.error.message).toContain(
          `/projects/${projectId}/plans/${planId}`
        )
      }
      expect(await approvals()).toHaveLength(0)
      expect(await statusOf(agreed)).toBe('proposed')
    })

    it('accepts only the agreed Decision that is not left out', async () => {
      const agreed = await decision('Agreed')
      const open = await decision('OPEN: Which store', {
        kind: 'open-question',
      })
      const rejected = await decision('Rejected', { status: 'rejected' })
      const excepted = await decision('Storage')

      const response = await chat(undefined, {
        statement: 'approved, except the one about storage',
        except: [number],
      })

      expect(response.body.data.stayed).toMatchObject([
        { id: open, reason: 'open-question' },
        { id: excepted, reason: 'excepted' },
      ])
      expect(await statusOf(agreed)).toBe('accepted')
      expect(await statusOf(open)).toBe('proposed')
      expect(await statusOf(rejected)).toBe('rejected')
      expect(await statusOf(excepted)).toBe('proposed')
    })

    it('refuses an exception that names no Decision, before anything is written', async () => {
      const agreed = await decision('Agreed')
      const response = await chat(undefined, {
        statement: 'approved, except 99',
        except: [99],
      })
      expect(response.status).toBe(400)
      expect(await statusOf(agreed)).toBe('proposed')
      expect(await approvals()).toHaveLength(0)
    })

    it('answers the same words again with the approval in force', async () => {
      await decision('Agreed')
      const first = await chat()
      const second = await chat()
      expect(second.body.data.unchanged).toBe(true)
      expect(second.body.data.approval.id).toBe(first.body.data.approval.id)
      expect(await approvals()).toHaveLength(1)
    })

    it('counts a later Decision as new, and accepts it when approved again', async () => {
      await decision('Agreed')
      await chat()
      const later = await decision('Later')
      expect(await statusOf(later)).toBe('proposed')
      const state = await asSession('get', `/plans/${planId}/approvals`)
      expect(state.body.data.newSinceApproval).toBe(1)

      await chat()
      expect(await statusOf(later)).toBe('accepted')
      expect((await approvals()).map((row) => row.endReason)).toEqual([
        'replaced',
        null,
      ])
    })

    it('keeps a Decision accepted and marks it when its text changes', async () => {
      const agreed = await decision('Agreed')
      await chat()
      const edited = await asPerson('get', `/decisions/${agreed}`)
      expect(edited.body.data.changedSinceAccepted).toBe(false)
      await request(app)
        .patch(`${base()}/decisions/${agreed}`)
        .set('x-876-service-token', 'scoped-test-token')
        .set('x-actor-session-token', OWNER)
        .send({ bodyMarkdown: 'Another body' })
      const after = await asPerson('get', `/decisions/${agreed}`)
      expect(after.body.data).toMatchObject({
        status: 'accepted',
        acceptedRevision: 1,
        currentRevision: 2,
        changedSinceAccepted: true,
      })
    })

    it('leaves one active approval when two arrive at once, each Decision accepted once', async () => {
      await decision('Agreed')
      const other = await session({ role: 'orchestrator' })
      const [first, second] = await Promise.all([
        chat(undefined, { statement: 'approved, go' }),
        chat(other, { statement: 'yes, approved' }),
      ])
      expect([first.status, second.status]).toEqual([201, 201])
      expect((await approvals()).map((row) => row.endReason).sort()).toEqual([
        null,
        'replaced',
      ])
      expect(
        first.body.data.accepted.length + second.body.data.accepted.length
      ).toBe(1)
      expect(
        await prisma.deliveryEvent.count({
          where: { tenantId, eventType: 'decision.accepted' },
        })
      ).toBe(1)
    })

    it('writes neither an approval nor an acceptance when it fails halfway', async () => {
      const agreed = await decision('Agreed')
      vi.mocked(approvalRepository.listOpenPlanRuns).mockRejectedValueOnce(
        new Error('lost')
      )
      const response = await chat()
      expect(response.status).toBe(500)
      expect(await approvals()).toHaveLength(0)
      expect(await statusOf(agreed)).toBe('proposed')
    })

    it('approves the Plans of a Goal', async () => {
      const agreed = await decision('Agreed')
      const response = await asPerson(
        'post',
        `/goals/${goalId}/approvals`
      ).send({})
      expect(response.status).toBe(201)
      expect(await statusOf(agreed)).toBe('accepted')
    })

    it('ends an approval with its Plan or Goal, and takes none afterwards', async () => {
      await asPerson('post', `/plans/${planId}/approvals`).send({})
      await asPerson('post', `/goals/${goalId}/approvals`).send({})
      await prisma.plan.update({
        where: { id: planId },
        data: { status: 'completed' },
      })
      await prisma.goal.update({
        where: { id: goalId },
        data: { status: 'canceled' },
      })
      expect((await approvals()).map((row) => row.endReason)).toEqual([
        'delivered',
        'canceled',
      ])
      expect((await chat()).status).toBe(409)
    })

    it('starts a Run without an approval and accepts nothing', async () => {
      const agreed = await decision('Agreed')
      await prisma.run.update({
        where: { id: runId },
        data: { status: 'ready' },
      })
      await prisma.plan.update({
        where: { id: planId },
        data: { status: 'draft' },
      })

      const result = await cascadeImplementationStart(tenantId, runId)

      expect(result.runStatusHops).toEqual(['implementing'])
      expect(result.activatedPlanIds).toEqual([planId])
      expect(await statusOf(agreed)).toBe('proposed')
      const notices = await prisma.executionNotice.findMany({
        where: { tenantId, recipientExecutionId: orchestrator },
      })
      expect(notices).toHaveLength(1)
      expect(notices[0]!.summary).toContain('This plan has no approval yet.')

      await chat()
      const answered = await prisma.executionNotice.findUniqueOrThrow({
        where: { id: notices[0]!.id },
      })
      expect(answered.seenAt).not.toBeNull()
    })
  }
)
