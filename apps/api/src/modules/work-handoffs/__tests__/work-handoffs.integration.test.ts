import request from 'supertest'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import type { IssuedWorkHandoff, WorkHandoff } from '@876/projects/contracts'
import { createApp } from '../../../application.js'
import { disconnectDb, prisma } from '../../../db/index.js'
import { generateId } from '../../../platform/ids.js'
import { providers, setProvidersForTest } from '../../../providers/index.js'
import { issueDelegationToken } from '../../delivery/delivery.delegation-service.js'
import { claimIssue } from '../../issue-claims/index.js'
import { hashHandoffKey } from '../work-handoffs.key.js'
import { createWorkspace, SERVICE_HEADERS, type Workspace } from './fixture.js'

const DAY = 86_400

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'work handoffs (real Postgres)',
  () => {
    const app = createApp()
    let workspace: Workspace
    let plan: { id: string; title: string; projectId: string }
    let firstIssue: { id: string; identifier: string }
    let secondIssue: { id: string; identifier: string }
    let first: { id: string; key: string; title: string; phaseId: string }
    let second: { id: string; key: string; title: string; phaseId: string }

    beforeEach(async () => {
      workspace = await createWorkspace()
      const { project } = workspace
      plan = await workspace.createPlan(project, 'Cloud work')
      firstIssue = await workspace.createIssue(project, 'Records')
      secondIssue = await workspace.createIssue(project, 'Routes')
      first = await workspace.createPhaseBrief(plan, 1, 'Records', [firstIssue])
      second = await workspace.createPhaseBrief(plan, 2, 'Routes', [
        secondIssue,
        firstIssue,
      ])
    })
    afterAll(() => disconnectDb())

    function post(
      path: string,
      body: object = {},
      headers: Record<string, string> = SERVICE_HEADERS
    ) {
      return request(app)
        .post(`${workspace.base}${path}`)
        .set(headers)
        .send(body)
    }
    function get(path = '', headers: Record<string, string> = SERVICE_HEADERS) {
      return request(app).get(`${workspace.base}${path}`).set(headers)
    }
    const input = (briefIds: string[], extra: object = {}) => ({
      briefIds,
      harness: 'claude-duet',
      model: 'example-model',
      ...extra,
    })
    async function created(
      briefIds = [first.id, second.id],
      extra: object = {}
    ): Promise<IssuedWorkHandoff> {
      const response = await post('', input(briefIds, extra))
      expect(response.status, JSON.stringify(response.body)).toBe(201)
      return response.body.data
    }

    describe('create', () => {
      it('keeps the order, takes the plan title and resolves one Issue per Brief', async () => {
        const { handoff, key } = await created([second.id, first.id])

        expect(handoff).toEqual({
          object: 'projects.work-handoff',
          id: expect.stringMatching(/^who_[0-9a-f]{32}$/),
          projectId: workspace.project.id,
          projectKey: workspace.project.key,
          planId: plan.id,
          title: 'Cloud work',
          harness: 'claude-duet',
          harnessName: 'Claude Duet',
          model: 'example-model',
          status: 'open',
          closeReason: null,
          key: {
            lastFour: key!.slice(-4),
            expiresAt: handoff.createdAt + 7 * DAY,
            state: 'active',
          },
          createdByUserId: null,
          createdByExecutionId: null,
          lastContactAt: null,
          createdAt: expect.any(Number),
          closedAt: null,
          items: [
            {
              position: 1,
              briefId: second.id,
              briefKey: second.key,
              title: 'Routes',
              // The phase has two Issues: the one linked first comes first.
              issueKey: secondIssue.identifier,
              issueKeys: [secondIssue.identifier, firstIssue.identifier],
              status: 'waiting',
              executionId: null,
              message: null,
              messageAt: null,
              startedAt: null,
              finishedAt: null,
              pullRequestUrl: null,
              awaitingReview: false,
            },
            expect.objectContaining({
              position: 2,
              briefId: first.id,
              issueKey: firstIssue.identifier,
            }),
          ],
        })
        expect(key).toMatch(/^pjho_[A-Za-z0-9_-]{43}$/)
      })

      it.each([
        ['claude-duet', 'claude-opus-5-6'],
        ['cloud-agent', null],
      ])(
        'records the model of %s when none is given',
        async (harness, model) => {
          const response = await request(app)
            .post(workspace.base)
            .set(SERVICE_HEADERS)
            .send({ briefIds: [first.id], harness })

          expect(response.status, response.text).toBe(201)
          expect(response.body.data.handoff.model).toBe(model)
        }
      )

      it.each(['codex-cloud', 'grok-bot'])(
        'asks %s for its model',
        async (harness) => {
          const response = await request(app)
            .post(workspace.base)
            .set(SERVICE_HEADERS)
            .send({ briefIds: [first.id], harness })

          expect(response.status).toBe(400)
          expect(response.body.error.param).toBe('model')
        }
      )

      it('stores only the hash and last four characters of the key', async () => {
        const { handoff, key } = await created()
        const row = await prisma.workHandoff.findUniqueOrThrow({
          where: { id: handoff.id },
        })

        expect(row.keyHash).toBe(hashHandoffKey(key!))
        expect(row.keyLastFour).toBe(key!.slice(-4))
        expect(
          JSON.stringify(row, (_name, value) =>
            typeof value === 'bigint' ? String(value) : value
          )
        ).not.toContain(key)
      })

      it('records one event without the key', async () => {
        const { handoff, key } = await created()
        const events = await prisma.deliveryEvent.findMany({
          where: { tenantId: workspace.tenantId, subjectId: handoff.id },
        })

        expect(events).toHaveLength(1)
        expect(events[0]).toMatchObject({
          eventType: 'work-handoff.created',
          subjectType: 'work-handoff',
          issueId: firstIssue.id,
          metadata: {
            harness: 'claude-duet',
            model: 'example-model',
            briefCount: 2,
          },
        })
        expect(JSON.stringify(events[0]!.metadata)).not.toContain(key)
      })

      it('uses the Issue and project of the Run for a Brief without a phase', async () => {
        const issue = await workspace.createIssue(workspace.project, 'Ad hoc')
        const run = await workspace.createRun(workspace.project, issue)
        const brief = await workspace.createBrief('Ad hoc Brief', {
          runId: run.id,
        })
        const { handoff } = await created([brief.id])

        expect(handoff.title).toBe('Ad hoc Brief')
        expect(handoff.planId).toBeNull()
        expect(handoff.items[0]!.issueKey).toBe(issue.identifier)
      })

      it('has no shared plan and takes the first Brief title for Briefs of two plans', async () => {
        const other = await workspace.createPlan(workspace.project, 'Other')
        const brief = await workspace.createPhaseBrief(
          other,
          1,
          'Elsewhere',
          []
        )
        const { handoff } = await created([first.id, brief.id])

        expect(handoff.planId).toBeNull()
        expect(handoff.title).toBe('Records')
        expect(handoff.items[1]!.issueKey).toBeNull()
      })

      it('takes the given title and key lifetime', async () => {
        const { handoff } = await created([first.id], {
          title: 'Mine',
          expiresInDays: 30,
        })

        expect(handoff.title).toBe('Mine')
        expect(handoff.key!.expiresAt).toBe(handoff.createdAt + 30 * DAY)
      })

      it('has no key anywhere when it is created without one', async () => {
        const { handoff, key } = await created([first.id], { withKey: false })

        expect(key).toBeNull()
        expect(handoff.key).toBeNull()
      })

      it.each([
        ['no Briefs', { briefIds: [] }],
        ['a repeated Brief', { briefIds: ['a', 'a'] }],
        ['an unknown harness', { harness: 'codex' }],
        ['31 days', { expiresInDays: 31 }],
        ['0 days', { expiresInDays: 0 }],
        ['an unknown field', { keyHash: 'x' }],
      ])('refuses %s', async (_name, change) => {
        const response = await post('', { ...input([first.id]), ...change })

        expect(response.status).toBe(400)
        expect(response.body.error.code).toBe('projects/invalid-request')
      })

      it('answers 404 for a missing Brief and one of another organization', async () => {
        const other = await createWorkspace()
        const otherPlan = await other.createPlan(other.project, 'Theirs')
        const theirs = await other.createPhaseBrief(otherPlan, 1, 'Theirs', [])
        for (const id of ['impbrf_missing', theirs.id]) {
          const response = await post('', input([first.id, id]))
          expect(response.status).toBe(404)
          expect(response.body.error.code).toBe('projects/brief-not-found')
        }
        expect(
          await prisma.workHandoff.count({
            where: { tenantId: workspace.tenantId },
          })
        ).toBe(0)
      })

      it('answers 409 for a closed Brief', async () => {
        await prisma.brief.update({
          where: { id: second.id },
          data: { status: 'completed', closedAt: workspace.at },
        })
        const response = await post('', input([first.id, second.id]))

        expect(response.status).toBe(409)
        expect(response.body.error.code).toBe('projects/brief-closed')
        expect(response.body.error.message).toContain(second.key)
      })

      it('answers 422 for Briefs of two projects', async () => {
        const project = await workspace.createProject()
        const otherPlan = await workspace.createPlan(project, 'Second project')
        const brief = await workspace.createPhaseBrief(otherPlan, 1, 'Far', [])
        const response = await post('', input([first.id, brief.id]))

        expect(response.status).toBe(422)
        expect(response.body.error.code).toBe(
          'projects/work-handoff-mixed-projects'
        )
      })

      it('names the Brief and the agent that already has it', async () => {
        await created([second.id])
        const response = await post(
          '',
          input([first.id, second.id], { harness: 'codex-cloud' })
        )

        expect(response.status).toBe(409)
        expect(response.body.error).toMatchObject({
          code: 'projects/work-handoff-brief-taken',
          message: `Brief ${second.key} is already with Claude Duet. Close that handoff first, or leave the Brief out.`,
        })
      })

      it('lets exactly one of several concurrent creates have a Brief', async () => {
        const responses = await Promise.all(
          Array.from({ length: 6 }, () => post('', input([first.id])))
        )
        const statuses = responses.map((response) => response.status).sort()

        expect(statuses).toEqual([201, 409, 409, 409, 409, 409])
        for (const response of responses.filter((r) => r.status === 409))
          expect(response.body.error.code).toBe(
            'projects/work-handoff-brief-taken'
          )
        expect(
          await prisma.workHandoffItem.count({ where: { briefId: first.id } })
        ).toBe(1)
      })

      it('refuses an unknown creator session', async () => {
        const response = await post(
          '',
          input([first.id], { createdByExecutionId: 'agex_missing' })
        )

        expect(response.status).toBe(404)
        expect(response.body.error.code).toBe('projects/execution-not-found')
      })
    })

    describe('read', () => {
      it('never returns the key or its hash', async () => {
        const { handoff, key } = await created()
        const hash = hashHandoffKey(key!)
        for (const path of ['', '?state=all', `/${handoff.id}`]) {
          const response = await get(path)
          const text = JSON.stringify(response.body)
          expect(response.status).toBe(200)
          expect(text).toContain(handoff.id)
          expect(text).not.toContain(key)
          expect(text).not.toContain(hash)
        }
      })

      it('filters by state and project, newest first, and stops at the limit', async () => {
        const closed = await created([first.id])
        await post(`/${closed.handoff.id}/close`)
        const open = await created([second.id])
        const project = await workspace.createProject()
        const otherPlan = await workspace.createPlan(project, 'Elsewhere')
        const brief = await workspace.createPhaseBrief(otherPlan, 1, 'Far', [])
        const elsewhere = await created([brief.id])
        await prisma.workHandoff.update({
          where: { id: elsewhere.handoff.id },
          data: { createdAt: workspace.at + 100n },
        })
        const ids = async (query: string) =>
          ((await get(query)).body.data.data as WorkHandoff[]).map((h) => h.id)

        expect(await ids('')).toEqual([elsewhere.handoff.id, open.handoff.id])
        expect(await ids('?state=closed')).toEqual([closed.handoff.id])
        expect(await ids(`?projectId=${project.id}`)).toEqual([
          elsewhere.handoff.id,
        ])
        const closedAt = (await get('?state=closed')).body.data.data[0].closedAt
        expect(await ids(`?state=all&closedAfter=${closedAt}`)).toEqual([
          elsewhere.handoff.id,
          open.handoff.id,
          closed.handoff.id,
        ])
        expect(await ids(`?state=all&closedAfter=${closedAt + 1}`)).toEqual([
          elsewhere.handoff.id,
          open.handoff.id,
        ])
        expect((await get('?closedAfter=yesterday')).status).toBe(400)
        const limited = await get('?state=all&limit=1')
        expect(limited.body.data).toMatchObject({
          object: 'list',
          has_more: true,
          data: [{ id: elsewhere.handoff.id }],
        })
      })

      it('answers 404 to another organization', async () => {
        const { handoff } = await created()
        const other = await createWorkspace()
        for (const response of [
          await request(app)
            .get(`${other.base}/${handoff.id}`)
            .set(SERVICE_HEADERS),
          await request(app)
            .post(`${other.base}/${handoff.id}/close`)
            .set(SERVICE_HEADERS),
          await request(app)
            .post(`${other.base}/${handoff.id}/key`)
            .set(SERVICE_HEADERS)
            .send({}),
        ]) {
          expect(response.status).toBe(404)
          expect(response.body.error.code).toBe(
            'projects/work-handoff-not-found'
          )
        }
        const listed = await request(app).get(other.base).set(SERVICE_HEADERS)
        expect(listed.body.data.data).toEqual([])
      })
    })

    describe('key', () => {
      it('replaces the key and forgets the old hash', async () => {
        const { handoff, key } = await created()
        const response = await post(`/${handoff.id}/key`, { expiresInDays: 2 })
        const replaced: IssuedWorkHandoff = response.body.data

        expect(response.status).toBe(200)
        expect(replaced.key).not.toBe(key)
        expect(replaced.handoff.key).toMatchObject({
          state: 'active',
          lastFour: replaced.key!.slice(-4),
        })
        expect(
          await prisma.workHandoff.count({
            where: { keyHash: hashHandoffKey(key!) },
          })
        ).toBe(0)
      })

      it('revokes the key, keeps the handoff open and can issue a new one', async () => {
        const { handoff } = await created()
        const revoked = await post(`/${handoff.id}/key/revoke`)
        const again = await post(`/${handoff.id}/key/revoke`)

        expect(revoked.body.data).toMatchObject({
          status: 'open',
          key: { state: 'revoked' },
        })
        expect(again.body).toEqual(revoked.body)
        const replaced = await post(`/${handoff.id}/key`)
        expect(replaced.body.data.handoff.key.state).toBe('active')
      })

      it('reads as expired once its time has passed', async () => {
        const { handoff } = await created()
        await prisma.workHandoff.update({
          where: { id: handoff.id },
          data: { keyExpiresAt: workspace.at - 1n },
        })

        expect((await get(`/${handoff.id}`)).body.data.key.state).toBe(
          'expired'
        )
      })
    })

    describe('close', () => {
      it('releases items, ends their sessions and claims, and leaves the Issue alone', async () => {
        const { handoff } = await created()
        const run = await workspace.createRun(workspace.project, firstIssue)
        const executionId = generateId('execution')
        await prisma.execution.create({
          data: {
            id: executionId,
            tenantId: workspace.tenantId,
            runId: run.id,
            briefId: first.id,
            assignedIssueId: firstIssue.id,
            role: 'implementer',
            status: 'running',
            startedAt: workspace.at,
            createdAt: workspace.at,
            updatedAt: workspace.at,
            runtimeBinding: {
              create: {
                provider: 'handoff',
                authority: 'external',
                runtimeStatus: 'connected',
              },
            },
          },
        })
        await prisma.$transaction((tx) =>
          claimIssue(tx, {
            organizationId: workspace.organizationId,
            tenantId: workspace.tenantId,
            projectId: workspace.project.id,
            issueId: firstIssue.id,
            runId: run.id,
            executionId,
            timestamp: workspace.at,
          })
        )
        await prisma.workHandoffItem.updateMany({
          where: { handoffId: handoff.id, position: 1 },
          data: { status: 'working', executionId },
        })
        const before = await prisma.issue.findUniqueOrThrow({
          where: { id: firstIssue.id },
        })

        const response = await post(`/${handoff.id}/close`)

        expect(response.status).toBe(200)
        expect(response.body.data).toMatchObject({
          status: 'closed',
          closeReason: 'closed',
          closedAt: expect.any(Number),
          key: { state: 'revoked' },
          items: [{ status: 'released' }, { status: 'released' }],
        })
        expect(
          await prisma.execution.findUniqueOrThrow({
            where: { id: executionId },
            include: { runtimeBinding: true },
          })
        ).toMatchObject({
          status: 'cancelled',
          sessionOutcome: 'cancelled',
          reportSummary: 'The handoff was closed',
          terminationReason: 'canceled: The handoff was closed',
          runtimeBinding: { runtimeStatus: 'cancelled' },
        })
        expect(
          await prisma.issueClaim.findFirstOrThrow({ where: { executionId } })
        ).toMatchObject({
          releasedAt: expect.any(BigInt),
          releaseReason: 'ended',
        })
        const after = await prisma.issue.findUniqueOrThrow({
          where: { id: firstIssue.id },
        })
        expect(before.status).toBe('in-progress')
        expect(after.status).toBe(before.status)
      })

      it('keeps a finished item and frees the released Briefs for another handoff', async () => {
        const { handoff } = await created()
        await prisma.workHandoffItem.updateMany({
          where: { handoffId: handoff.id, position: 1 },
          data: { status: 'finished' },
        })
        const closed = await post(`/${handoff.id}/close`)

        expect(
          (closed.body.data as WorkHandoff).items.map((item) => item.status)
        ).toEqual(['finished', 'released'])
        await created([second.id])
      })

      it('answers 409 to a second close and to a new key', async () => {
        const { handoff } = await created()
        await post(`/${handoff.id}/close`)
        for (const path of ['close', 'key']) {
          const response = await post(`/${handoff.id}/${path}`)
          expect(response.status).toBe(409)
          expect(response.body.error.code).toBe('projects/work-handoff-closed')
        }
      })
    })

    describe('access', () => {
      const member = {
        ...SERVICE_HEADERS,
        'x-actor-membership-id': 'mem_handoff',
      }
      beforeEach(() => {
        setProvidersForTest({
          identity: {
            ...providers.identity,
            loadCoreTeamPeople: async () => [
              {
                membershipId: 'mem_handoff',
                userId: 'usr_handoff',
                organizationRole: 'member',
                status: 'active',
                memberType: 'member',
                projectsAccess: true,
                permissions: [],
              },
            ],
          },
          flags: {
            resolveTeamFlags: async () => new Set(),
            evaluateTeamFlags: async () => new Set(),
          },
        })
      })

      it('hides the handoffs of a private project from a member who is not in it', async () => {
        const project = await workspace.createProject('private')
        const hiddenPlan = await workspace.createPlan(project, 'Hidden')
        const brief = await workspace.createPhaseBrief(hiddenPlan, 1, 'Hid', [])
        const { handoff } = await created([brief.id])

        for (const response of [
          await get(`/${handoff.id}`, member),
          await post(`/${handoff.id}/close`, {}, member),
          await post(`/${handoff.id}/key`, {}, member),
          await post(`/${handoff.id}/key/revoke`, {}, member),
        ]) {
          expect(response.status).toBe(404)
          expect(response.body.error.code).toBe(
            'projects/work-handoff-not-found'
          )
        }
        expect((await get('', member)).body.data.data).toEqual([])
      })

      it('checks the project of every Brief, not only the first', async () => {
        const project = await workspace.createProject('private')
        const hiddenPlan = await workspace.createPlan(project, 'Hidden')
        const brief = await workspace.createPhaseBrief(hiddenPlan, 1, 'Hid', [])

        for (const briefIds of [[brief.id], [first.id, brief.id]]) {
          const response = await post('', input(briefIds), member)
          expect(response.status).toBe(404)
          expect(response.body.error.code).toBe('projects/brief-not-found')
        }
        const allowed = await post('', input([first.id]), member)
        expect(allowed.status).toBe(201)
      })

      it('refuses a delegated worker, whatever its role', async () => {
        const { handoff } = await created([second.id])
        const run = await workspace.createRun(workspace.project, firstIssue)
        for (const role of ['implementer', 'orchestrator']) {
          const executionId = generateId('execution')
          await prisma.execution.create({
            data: {
              id: executionId,
              tenantId: workspace.tenantId,
              runId: run.id,
              role,
              status: 'running',
              createdAt: workspace.at,
              updatedAt: workspace.at,
            },
          })
          const token = await issueDelegationToken(
            workspace.organizationId,
            executionId,
            {}
          )
          if (token.error) throw new Error(token.error.message)
          const worker = { authorization: `Bearer ${token.data.token}` }
          for (const response of [
            await post('', input([first.id]), worker),
            await post(`/${handoff.id}/key`, {}, worker),
            await post(`/${handoff.id}/key/revoke`, {}, worker),
            await post(`/${handoff.id}/close`, {}, worker),
          ])
            expect(response.status).toBe(403)
        }
      })

      it('refuses a request without credentials', async () => {
        expect((await get('', {})).status).toBe(401)
        expect((await post('', input([first.id]), {})).status).toBe(401)
      })
    })
  }
)
