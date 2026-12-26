import request from 'supertest'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../../../application.js'
import { disconnectDb, prisma } from '../../../db/index.js'
import { generateId } from '../../../platform/ids.js'
import { nowUnixSeconds } from '../../../platform/timestamps.js'
import { claimIssue } from '../../issue-claims/index.js'
import { agentClient, handOver, sessionOf } from './agent-fixture.js'
import { createWorkspace, SERVICE_HEADERS, type Workspace } from './fixture.js'

const REPORT = '# Report\n\n## Summary\n\nDone.\n'
const PULL = 'https://github.com/example/repository/pull/7'

type Step = 'start' | 'update' | 'blocked' | 'finish'
type State = 'waiting' | 'working' | 'blocked' | 'finished' | 'released'

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'handoff items (real Postgres)',
  () => {
    const app = createApp()
    const agent = agentClient(app)
    let workspace: Workspace
    let plan: { id: string; title: string; projectId: string }
    let issues: { id: string; identifier: string }[]
    let briefs: { id: string; key: string; title: string; phaseId: string }[]

    beforeEach(async () => {
      workspace = await createWorkspace()
      const { project } = workspace
      plan = await workspace.createPlan(project, 'Cloud work')
      issues = [
        await workspace.createIssue(project, 'Records'),
        await workspace.createIssue(project, 'Routes'),
      ]
      briefs = [
        await workspace.createPhaseBrief(plan, 1, 'Records', [issues[0]!]),
        await workspace.createPhaseBrief(plan, 2, 'Routes', [issues[1]!]),
      ]
    })
    afterAll(() => disconnectDb())

    function send(
      key: string,
      step: Step,
      item = 1,
      options: { body?: string | object; query?: string; type?: string } = {}
    ) {
      const { query = '', ...rest } = options
      return agent('post', `/handoff/items/${item}/${step}${query}`, {
        key,
        ...rest,
      })
    }
    async function ok(...args: Parameters<typeof send>) {
      const response = await send(...args)
      expect(response.status, response.text).toBe(200)
      expect(response.body.error).toBeNull()
      return response.body.data
    }
    const issueStatus = async (index = 0) =>
      (
        await prisma.issue.findUniqueOrThrow({
          where: { id: issues[index]!.id },
        })
      ).status

    /** Brings item 1 to a state the way it would happen. */
    async function bring(
      { handoff, key }: Awaited<ReturnType<typeof handOver>>,
      state: State
    ) {
      if (state === 'waiting') return
      await ok(key, 'start')
      if (state === 'blocked')
        await ok(key, 'blocked', 1, { body: { message: 'No access' } })
      if (state === 'finished') await ok(key, 'finish', 1, { body: REPORT })
      if (state === 'released') {
        const { session } = await sessionOf(handoff.id, 1)
        await prisma.workHandoffItem.updateMany({
          where: { executionId: session.id },
          data: { status: 'released' },
        })
      }
    }

    describe('every step from every state', () => {
      const table: Record<State, Record<Step, State | 409>> = {
        waiting: {
          start: 'working',
          update: 'working',
          blocked: 'blocked',
          finish: 'finished',
        },
        working: {
          start: 'working',
          update: 'working',
          blocked: 'blocked',
          finish: 'finished',
        },
        blocked: {
          start: 'working',
          update: 'working',
          blocked: 'blocked',
          finish: 'finished',
        },
        finished: {
          start: 409,
          update: 409,
          blocked: 409,
          finish: 'finished',
        },
        released: { start: 409, update: 409, blocked: 409, finish: 409 },
      }
      for (const [state, steps] of Object.entries(table) as [
        State,
        Record<Step, State | 409>,
      ][])
        for (const [step, expected] of Object.entries(steps) as [
          Step,
          State | 409,
        ][])
          it(`${state}: ${step} gives ${expected}`, async () => {
            const given = await handOver(app, workspace, briefs)
            await bring(given, state)
            const before = await prisma.workHandoffItem.findFirstOrThrow({
              where: { handoffId: given.handoff.id, position: 1 },
            })
            const response = await send(given.key, step, 1, {
              ...(step === 'finish' ? { body: REPORT } : {}),
              ...(step === 'update' || step === 'blocked'
                ? { body: { message: 'A new message' } }
                : {}),
            })
            const after = await prisma.workHandoffItem.findFirstOrThrow({
              where: { handoffId: given.handoff.id, position: 1 },
            })

            if (expected === 409) {
              expect(response.status).toBe(409)
              expect(response.body.error.code).toBe(
                `projects/work-handoff-item-${state}`
              )
              expect(response.body.error.message).toContain('Item 1')
              expect(after).toEqual(before)
              return
            }
            expect(response.status, response.text).toBe(200)
            expect(response.body.data.item.status).toBe(expected)
            expect(after.status).toBe(expected)
            expect(after.executionId).not.toBeNull()
            const keepsMessage = step === 'start' || step === 'finish'
            expect(after.message).toBe(
              keepsMessage ? before.message : 'A new message'
            )
            if (keepsMessage && state === expected)
              expect(after).toEqual(before)
          })
    })

    describe('start', () => {
      it('opens a session of its own and claims the Issue', async () => {
        const { handoff, key } = await handOver(app, workspace, briefs)
        const { item, next } = await ok(key, 'start')
        expect(item).toEqual({
          item: 1,
          brief: briefs[0]!.key,
          title: 'Records',
          issue: issues[0]!.identifier,
          status: 'working',
          message: null,
          pullRequest: null,
        })
        expect(next).toMatchObject({ item: 2, status: 'waiting' })

        const { session, brief, startedAt } = await sessionOf(handoff.id, 1)
        expect(session).toMatchObject({
          status: 'running',
          role: 'implementer',
          parentExecutionId: null,
          harnessKey: 'claude-duet',
          rawModelIdentifier: 'example-model',
          assignedIssueId: issues[0]!.id,
          startedAt,
        })
        expect(session.sourceRef).toMatch(/^work-handoff:whi_/)
        expect(session.runtimeBinding).toMatchObject({
          provider: 'handoff',
          authority: 'external',
          runtimeStatus: 'connected',
          pid: null,
          machineId: null,
          heartbeatAt: null,
        })
        expect(session.run.issueId).toBe(issues[0]!.id)
        expect(brief.runId).toBe(session.runId)
        expect(session.issueClaims).toEqual([
          expect.objectContaining({
            issueId: issues[0]!.id,
            releasedAt: null,
          }),
        ])
        expect(await issueStatus()).toBe('in-progress')
      })

      it('uses the open Run of the Brief', async () => {
        const run = await workspace.createRun(workspace.project, issues[0]!)
        const brief = await workspace.createBrief('In a Run', { runId: run.id })
        const { handoff, key } = await handOver(app, workspace, [brief])
        await ok(key, 'start')
        const { session } = await sessionOf(handoff.id, 1)
        expect(session.runId).toBe(run.id)
      })

      it('uses an open Run of the Issue when the own one is closed', async () => {
        const closed = await workspace.createRun(workspace.project, issues[0]!)
        await prisma.run.update({
          where: { id: closed.id },
          data: { status: 'completed' },
        })
        await prisma.brief.update({
          where: { id: briefs[0]!.id },
          data: { runId: closed.id },
        })
        const { handoff, key } = await handOver(app, workspace, briefs)
        await ok(key, 'start')
        const { session } = await sessionOf(handoff.id, 1)
        expect(session.runId).not.toBe(closed.id)
        expect(session.run).toMatchObject({ issueId: issues[0]!.id })
      })

      it('makes one session when starts arrive together', async () => {
        const { handoff, key } = await handOver(app, workspace, briefs)
        const answers = await Promise.all(
          Array.from({ length: 5 }, () => send(key, 'start'))
        )
        expect(answers.map(({ status }) => status)).toEqual(Array(5).fill(200))
        const { session } = await sessionOf(handoff.id, 1)
        expect(
          await prisma.execution.findMany({
            where: { briefId: briefs[0]!.id },
            select: { id: true },
          })
        ).toEqual([{ id: session.id }])
      })

      it('joins an Issue that an orchestrator already claimed', async () => {
        const run = await workspace.createRun(workspace.project, issues[0]!)
        const holder = generateId('execution')
        const at = BigInt(nowUnixSeconds())
        await prisma.execution.create({
          data: {
            id: holder,
            tenantId: workspace.tenantId,
            runId: run.id,
            role: 'orchestrator',
            status: 'running',
            createdAt: at,
            updatedAt: at,
          },
        })
        await prisma.$transaction((tx) =>
          claimIssue(tx, {
            organizationId: workspace.organizationId,
            tenantId: workspace.tenantId,
            projectId: workspace.project.id,
            issueId: issues[0]!.id,
            runId: run.id,
            executionId: holder,
            timestamp: at,
          })
        )
        const { key } = await handOver(app, workspace, briefs)
        await ok(key, 'start')
        expect(
          await prisma.issueClaim.count({
            where: { issueId: issues[0]!.id, releasedAt: null },
          })
        ).toBe(2)
      })

      it('leaves an item waiting while an open Decision blocks its Brief', async () => {
        const at = BigInt(nowUnixSeconds())
        const decisionId = generateId('decision')
        await prisma.decision.create({
          data: {
            id: decisionId,
            tenantId: workspace.tenantId,
            projectId: workspace.project.id,
            planId: plan.id,
            phaseId: briefs[0]!.phaseId,
            title: 'Which store?',
            kind: 'open-question',
            number: 4,
            bodyMarkdown: 'OPEN: Postgres',
            createdAt: at,
            updatedAt: at,
          },
        })
        const { handoff, key } = await handOver(app, workspace, briefs)
        for (const step of ['start', 'update', 'blocked', 'finish'] as const) {
          const response = await send(key, step)
          expect(response.status).toBe(409)
          expect(response.body.error).toEqual({
            code: 'projects/brief-blocked-by-decision',
            message: expect.stringContaining('"Which store?"'),
          })
          expect(response.text).not.toContain(decisionId)
        }
        const item = await prisma.workHandoffItem.findFirstOrThrow({
          where: { handoffId: handoff.id, position: 1 },
        })
        expect(item).toMatchObject({ status: 'waiting', executionId: null })
        expect(
          await prisma.execution.count({ where: { briefId: briefs[0]!.id } })
        ).toBe(0)
      })

      it('says what to do when the Brief was closed meanwhile', async () => {
        const { key } = await handOver(app, workspace, briefs)
        await prisma.brief.update({
          where: { id: briefs[0]!.id },
          data: { status: 'completed', closedAt: 1n },
        })
        const response = await send(key, 'start')
        expect(response.status).toBe(409)
        expect(response.body.error.message).toBe(
          'The Brief of item 1 is already closed. Say so in your final message and go on with the next item.'
        )
      })

      it('names no Run when an item cannot be placed', async () => {
        const run = await workspace.createRun(workspace.project, issues[0]!)
        const brief = await workspace.createBrief('Placed', { runId: run.id })
        const { key } = await handOver(app, workspace, [brief])
        await prisma.run.update({
          where: { id: run.id },
          data: { status: 'completed' },
        })
        const response = await send(key, 'start')
        expect(response.status).toBe(409)
        expect(response.body.error.code).toBe(
          'projects/work-handoff-item-unavailable'
        )
        expect(response.text).not.toMatch(/run_|brf_|iss_/)
      })
    })

    describe('update and blocked', () => {
      it('writes the message and the activity of the session', async () => {
        const { handoff, key } = await handOver(app, workspace, briefs)
        const { item } = await ok(key, 'update', 1, {
          body: { message: '  Running\r\n the\n\ntests ' },
        })
        expect(item).toMatchObject({
          status: 'working',
          message: 'Running the tests',
        })
        const { session, messageAt } = await sessionOf(handoff.id, 1)
        expect(session).toMatchObject({
          sessionNote: 'Running the tests',
          lastServerActivityAt: messageAt,
          lastSessionUpdateAt: messageAt,
        })
        expect(session.runtimeBinding!.heartbeatAt).toBeNull()

        await ok(key, 'blocked', 1, { body: { message: 'No access' } })
        const blocked = await sessionOf(handoff.id, 1)
        expect(blocked).toMatchObject({
          status: 'blocked',
          message: 'No access',
        })
        expect(blocked.session.status).toBe('running')
        expect(blocked.brief.status).not.toBe('failed')
      })

      it.each([
        ['no text', { message: '   ' }],
        ['501 characters', { message: 'a'.repeat(501) }],
        ['no message', { text: 'secret words' }],
        ['a number', { message: 5 }],
        ['a list', ['secret words']],
      ])('refuses %s without repeating it', async (_name, body) => {
        const { key } = await handOver(app, workspace, briefs)
        const response = await send(key, 'update', 1, { body })
        expect(response.status).toBe(400)
        expect(response.body.error).toEqual({
          code: 'projects/invalid-request',
          message:
            'Send {"message":"…"} with 1 to 500 characters and Content-Type: application/json.',
        })
      })

      it('accepts 500 characters', async () => {
        const { key } = await handOver(app, workspace, briefs)
        await ok(key, 'update', 1, { body: { message: 'a'.repeat(500) } })
      })

      it('says what to send when curl adds its own content type', async () => {
        const { key } = await handOver(app, workspace, briefs)
        const response = await send(key, 'update', 1, {
          type: 'application/x-www-form-urlencoded',
          body: '{"message":"secret words"}',
        })
        expect(response.status).toBe(400)
        expect(response.text).toContain('application/json')
        expect(response.text).not.toContain('secret words')
      })
    })

    describe('finish', () => {
      it('completes the Brief and links the pull request without assuming it is open', async () => {
        const { handoff, key } = await handOver(app, workspace, briefs)
        await ok(key, 'start')
        const { item, next } = await ok(key, 'finish', 1, {
          body: REPORT,
          query: `?result=completed&pullRequest=${PULL}`,
        })
        expect(item).toMatchObject({ status: 'finished', pullRequest: PULL })
        expect(next).toMatchObject({ item: 2 })

        const done = await sessionOf(handoff.id, 1)
        expect(done.pullRequestUrl).toBe(PULL)
        expect(done.brief.status).toBe('completed')
        expect(done.session).toMatchObject({
          status: 'completed',
          sessionOutcome: 'completed',
          finishedAt: done.finishedAt,
          reportResult: 'completed',
        })
        expect(done.session.runtimeBinding!.runtimeStatus).toBe('exited')
        expect(done.session.issueClaims).toEqual([
          expect.objectContaining({ releaseReason: 'ended' }),
        ])
        expect(done.session.reports).toEqual([
          expect.objectContaining({
            status: 'final',
            kind: 'implementation',
            result: 'completed',
            bodyMarkdown: expect.stringContaining('## Summary\n\nDone.'),
          }),
        ])
        expect(done.session.run.status).toBe('implementing')
        expect(await issueStatus()).toBe('in-progress')
        expect(
          await prisma.workItemDevelopmentLink.findMany({
            where: { workItemId: issues[0]!.id },
          })
        ).toEqual([
          expect.objectContaining({ kind: 'pull-request', url: PULL }),
        ])
      })

      it('makes one report from the same report sent twice or together', async () => {
        const { handoff, key } = await handOver(app, workspace, briefs)
        const answers = await Promise.all(
          Array.from({ length: 4 }, () =>
            send(key, 'finish', 1, { body: REPORT })
          )
        )
        expect(answers.map(({ status }) => status)).toEqual(Array(4).fill(200))
        const once = await sessionOf(handoff.id, 1)
        await ok(key, 'finish', 1, { body: REPORT })
        const again = await sessionOf(handoff.id, 1)
        expect(once.session.reports).toHaveLength(1)
        expect(again).toEqual(once)
      })

      it('replaces the report with a different one, and back again', async () => {
        const { handoff, key } = await handOver(app, workspace, briefs)
        await ok(key, 'finish', 1, { body: REPORT, query: '?result=partial' })
        const first = await sessionOf(handoff.id, 1)
        expect(first.session.sessionOutcome).toBe('handed_off')
        expect(first.brief.status).not.toBe('completed')
        expect(await issueStatus()).toBe('in-progress')

        await ok(key, 'finish', 1, { body: `${REPORT}\nMore.` })
        await ok(key, 'finish', 1, { body: REPORT })
        const { session, brief, finishedAt } = await sessionOf(handoff.id, 1)
        expect(
          session.reports.map(({ status, result }) => [status, result])
        ).toEqual([
          ['superseded', 'partial'],
          ['superseded', 'completed'],
          ['final', 'completed'],
        ])
        expect(session.reports[2]!.supersedesReportId).toBe(
          session.reports[1]!.id
        )
        expect(session.sessionOutcome).toBe('completed')
        expect(finishedAt).toBe(first.finishedAt)
        expect(brief.status).toBe('completed')
        expect(await issueStatus()).toBe('in-progress')
      })

      it('replaces the report when only its result changed', async () => {
        const { handoff, key } = await handOver(app, workspace, briefs)
        await ok(key, 'finish', 1, { body: REPORT, query: '?result=failed' })
        const failed = await sessionOf(handoff.id, 1)
        expect(failed.session.status).toBe('failed')
        expect(failed.brief.status).toBe('failed')
        expect(await issueStatus()).toBe('in-progress')

        await ok(key, 'finish', 1, { body: REPORT })
        const fixed = await sessionOf(handoff.id, 1)
        expect(fixed.session.status).toBe('completed')
        expect(fixed.session.reports).toHaveLength(2)
        expect(await issueStatus()).toBe('in-progress')
      })

      it('adds a pull request to the same report', async () => {
        const { handoff, key } = await handOver(app, workspace, briefs)
        await ok(key, 'finish', 1, { body: REPORT })
        const { item } = await ok(key, 'finish', 1, {
          body: REPORT,
          query: `?pullRequest=${PULL}`,
        })
        expect(item.pullRequest).toBe(PULL)
        const { session } = await sessionOf(handoff.id, 1)
        expect(session.reports).toHaveLength(1)
      })

      it('never moves back an Issue that is Done', async () => {
        const { key } = await handOver(app, workspace, briefs)
        await prisma.issue.update({
          where: { id: issues[0]!.id },
          data: { status: 'done' },
        })
        const before = await issueStatus()
        await ok(key, 'start')
        await ok(key, 'finish', 1, { body: REPORT })
        expect(before).toBe('done')
        expect(await issueStatus()).toBe('done')
      })

      it('closes the handoff with its last item, and still takes a new report', async () => {
        const { handoff, key } = await handOver(app, workspace, briefs)
        await ok(key, 'finish', 2, { body: REPORT })
        const open = await prisma.workHandoff.findUniqueOrThrow({
          where: { id: handoff.id },
        })
        expect(open.status).toBe('open')
        const { next } = await ok(key, 'finish', 1, { body: REPORT })
        expect(next).toBeNull()
        const closed = await prisma.workHandoff.findUniqueOrThrow({
          where: { id: handoff.id },
        })
        expect(closed).toMatchObject({
          status: 'closed',
          closeReason: 'finished',
          keyRevokedAt: null,
        })

        await agent('get', '/handoff', { key }).expect(200)
        await agent('get', '/handoff/items/1/brief', { key }).expect(200)
        await agent('get', '/handoff/decisions', { key }).expect(200)
        for (const step of ['start', 'update', 'blocked'] as const)
          expect((await send(key, step)).status).toBe(401)
        await ok(key, 'finish', 1, { body: `${REPORT}\nCorrected.` })
        const { session } = await sessionOf(handoff.id, 1)
        expect(session.reports).toHaveLength(2)
        expect(
          await prisma.workHandoff.findUniqueOrThrow({
            where: { id: handoff.id },
          })
        ).toMatchObject({ closedAt: closed.closedAt })

        await request(app)
          .post(`${workspace.base}/${handoff.id}/key/revoke`)
          .set(SERVICE_HEADERS)
          .expect(200)
        expect((await agent('get', '/handoff', { key })).status).toBe(401)
        expect((await send(key, 'finish')).status).toBe(401)
      })

      it.each([
        ['an empty report', { body: ' \n ' }, 'empty'],
        [
          'another content type',
          { body: { report: 'secret words' }, type: 'application/json' },
          'text/markdown',
        ],
        [
          'the content type curl adds',
          { body: 'secret words', type: 'application/x-www-form-urlencoded' },
          'text/markdown',
        ],
        ['an unknown result', { query: '?result=done' }, 'completed, partial'],
        [
          'another site as pull request',
          { query: '?pullRequest=https://example.com/a/b/pull/1' },
          'github.com',
        ],
        [
          'two pull requests',
          { query: `?pullRequest=${PULL}&pullRequest=${PULL}` },
          'github.com',
        ],
      ])('refuses %s', async (_name, options, hint) => {
        const { handoff, key } = await handOver(app, workspace, briefs)
        const response = await send(key, 'finish', 1, options)
        expect(response.status).toBe(400)
        expect(response.body.error.message).toContain(hint)
        expect(response.text).not.toContain('secret words')
        const item = await prisma.workHandoffItem.findFirstOrThrow({
          where: { handoffId: handoff.id, position: 1 },
        })
        expect(item.status).toBe('waiting')
      })

      it('takes 256 KB and refuses more', async () => {
        const { key } = await handOver(app, workspace, briefs)
        await ok(key, 'finish', 1, {
          body: `# R\n${'a'.repeat(256 * 1024 - 4)}`,
        })
        const response = await send(key, 'finish', 2, {
          body: 'a'.repeat(256 * 1024 + 1),
        })
        expect(response.status).toBe(413)
        expect(response.body.error).toEqual({
          code: 'projects/request-too-large',
          message: 'The request is too large. Send at most 256 KB.',
        })
      })
    })

    describe('reading', () => {
      it('lists the items without ids', async () => {
        const { key } = await handOver(app, workspace, briefs)
        await ok(key, 'finish', 1, { body: REPORT })
        const response = await agent('get', '/handoff', { key })
        expect(response.body).toEqual({
          data: {
            title: 'Cloud work',
            project: workspace.project.key,
            status: 'open',
            items: [
              expect.objectContaining({ item: 1, status: 'finished' }),
              expect.objectContaining({ item: 2, status: 'waiting' }),
            ],
            next: expect.objectContaining({ item: 2, title: 'Routes' }),
          },
          error: null,
        })
        expect(response.headers['cache-control']).toBe('no-store')
        expect(response.text).not.toMatch(
          /\b(who|whi|ten|prj|brf|brief|iss|run|agex|plan)_[0-9a-f]{20}/
        )
      })

      it('returns a Brief as Markdown', async () => {
        const { key } = await handOver(app, workspace, briefs)
        const response = await agent('get', '/handoff/items/2/brief', { key })
        expect(response.headers['content-type']).toBe(
          'text/markdown; charset=utf-8'
        )
        expect(response.text).toBe('# Routes\n\nBuild it.\n')
      })

      it('returns the Decisions of the plan alone, and nothing without a plan', async () => {
        const otherPlan = await workspace.createPlan(
          workspace.project,
          'Other plan'
        )
        const at = BigInt(nowUnixSeconds())
        const decide = (planId: string, number: number, status = 'accepted') =>
          prisma.decision.create({
            data: {
              id: generateId('decision'),
              tenantId: workspace.tenantId,
              projectId: workspace.project.id,
              planId,
              title: `Choice ${number}`,
              status,
              number,
              bodyMarkdown: `Because ${number}.`,
              consequencesMarkdown: number === 1 ? 'It costs more.' : '',
              createdAt: at,
              updatedAt: at,
            },
          })
        await decide(plan.id, 2)
        await decide(plan.id, 1)
        await decide(plan.id, 3, 'superseded')
        await decide(otherPlan.id, 9)
        const { key } = await handOver(app, workspace, briefs)
        const response = await agent('get', '/handoff/decisions', { key })
        expect(response.headers['content-type']).toBe(
          'text/markdown; charset=utf-8'
        )
        expect(response.text).toBe(
          '# D01: Choice 1\n\nStatus: accepted\n\nBecause 1.\n\n## Consequences\n\nIt costs more.\n\n' +
            '# D02: Choice 2\n\nStatus: accepted\n\nBecause 2.\n'
        )

        const run = await workspace.createRun(workspace.project, issues[0]!)
        const loose = await workspace.createBrief('Loose', { runId: run.id })
        const alone = await handOver(app, workspace, [loose])
        const none = await agent('get', '/handoff/decisions', {
          key: alone.key,
        })
        expect(none.status).toBe(200)
        expect(none.text).toBe('')
      })

      it.each(['0', '3', '-1', '1.5', 'x', '99999999999'])(
        'answers 404 for item %s',
        async (item) => {
          const { key } = await handOver(app, workspace, briefs)
          for (const [method, path] of [
            ['get', 'brief'],
            ['post', 'start'],
            ['post', 'update'],
            ['post', 'blocked'],
            ['post', 'finish'],
          ] as const) {
            const response = await agent(
              method,
              `/handoff/items/${item}/${path}`,
              { key }
            )
            expect(response.status, path).toBe(404)
            expect(response.body.error.code).toBe(
              'projects/work-handoff-item-not-found'
            )
          }
        }
      )
    })
  }
)
