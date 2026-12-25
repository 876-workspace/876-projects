import request from 'supertest'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../../../application.js'
import { disconnectDb, prisma } from '../../../db/index.js'
import { generateId } from '../../../platform/ids.js'
import { reconcileSignedMerge } from '../../development-links/index.js'
import { closeExpiredHandoffs } from '../work-handoffs.expiry.js'
import { agentClient, handOver, sessionOf } from './agent-fixture.js'
import { createWorkspace, SERVICE_HEADERS, type Workspace } from './fixture.js'

const REPOSITORY = 'example/repository'
const PULL = `https://github.com/${REPOSITORY}/pull/7`
const SHA = 'a'.repeat(40)

type Issue = { id: string; identifier: string }

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'handoff state from Issues, pull requests and workers (real Postgres)',
  () => {
    const app = createApp()
    const agent = agentClient(app)
    let workspace: Workspace
    let plan: { id: string; title: string; projectId: string }
    let runIssue: Issue
    let run: { id: string }
    let issues: Issue[]
    let briefs: { id: string; phaseId: string }[]

    beforeEach(async () => {
      workspace = await createWorkspace()
      const { project } = workspace
      plan = await workspace.createPlan(project, 'Cloud work')
      runIssue = await workspace.createIssue(project, 'Whole plan')
      run = await workspace.createRun(project, runIssue)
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

    const api = (path: string) =>
      `/v1/organizations/${workspace.organizationId}${path}`

    async function move(issue: Issue, status: string) {
      const response = await request(app)
        .patch(api(`/issues/${issue.id}`))
        .set(SERVICE_HEADERS)
        .send({ status })
      expect(response.status, response.text).toBe(200)
    }
    async function read(handoffId: string) {
      const response = await request(app)
        .get(`${workspace.base}/${handoffId}`)
        .set(SERVICE_HEADERS)
      expect(response.status, response.text).toBe(200)
      return response.body.data
    }
    const statuses = (handoff: { items: { status: string }[] }) =>
      handoff.items.map(({ status }) => status)

    /** A pull request linked to an Issue, as the GitHub connection stores it. */
    async function repository(issueId: string) {
      const at = workspace.at
      const id = generateId('repository')
      await prisma.repository.create({
        data: {
          id,
          tenantId: workspace.tenantId,
          name: REPOSITORY,
          createdAt: at,
          updatedAt: at,
        },
      })
      await prisma.workItemDevelopmentLink.create({
        data: {
          id: generateId('developmentLink'),
          tenantId: workspace.tenantId,
          workItemId: issueId,
          kind: 'pull-request',
          url: PULL,
          externalId: '7',
          state: 'open',
          repositoryId: id,
          createdAt: at,
          updatedAt: at,
        },
      })
      return id
    }
    function merge(repositoryId: string) {
      return reconcileSignedMerge(
        workspace.tenantId,
        repositoryId,
        REPOSITORY,
        {
          action: 'closed',
          installation: { id: 1 },
          repository: { id: 1 },
          pull_request: {
            number: 7,
            merged: true,
            html_url: PULL,
            merge_commit_sha: SHA,
            head: { sha: SHA },
          },
        }
      )
    }
    function startWorker(briefId: string, extra: object = {}) {
      return request(app)
        .post(api(`/delivery/runs/${run.id}/executions`))
        .set(SERVICE_HEADERS)
        .send({ role: 'implementer', briefId, ...extra })
    }

    it('finishes an item when every Issue of its phase is done', async () => {
      const extra = await workspace.createIssue(workspace.project, 'Exports')
      const brief = await workspace.createPhaseBrief(plan, 3, 'Exports', [
        issues[0]!,
        extra,
      ])
      const { handoff } = await handOver(app, workspace, [brief, briefs[1]!])

      await move(issues[0]!, 'done')
      expect(statuses(await read(handoff.id))).toEqual(['waiting', 'waiting'])

      await move(extra, 'done')
      const settled = await read(handoff.id)
      expect(statuses(settled)).toEqual(['finished', 'waiting'])
      expect(settled.items[0].finishedAt).not.toBeNull()
      expect(settled.status).toBe('open')
    })

    it('uses the Issue of the Run for a phase without its own Issue', async () => {
      const own = await workspace.createPhaseBrief(plan, 3, 'Polish', [])
      await prisma.brief.update({
        where: { id: own.id },
        data: { phaseId: own.phaseId, runId: run.id },
      })
      const { handoff } = await handOver(app, workspace, [own])

      await move(runIssue, 'done')

      expect(await read(handoff.id)).toMatchObject({
        status: 'closed',
        closeReason: 'finished',
        items: [{ status: 'finished', issueKey: runIssue.identifier }],
      })
    })

    it('finishes the item whose pull request merged', async () => {
      const { handoff } = await handOver(app, workspace, briefs)
      await prisma.workHandoffItem.updateMany({
        where: { handoffId: handoff.id, position: 2 },
        data: { pullRequestUrl: PULL },
      })
      // The link is to another Issue, so only the pull request can say it.
      const repositoryId = await repository(runIssue.id)

      await merge(repositoryId)

      const settled = await read(handoff.id)
      expect(statuses(settled)).toEqual(['waiting', 'finished'])
      expect(settled.items[1].pullRequestUrl).toBe(PULL)
    })

    it('finishes the item with a merged pull request linked to its Brief', async () => {
      const { handoff } = await handOver(app, workspace, briefs)
      await prisma.brief.update({
        where: { id: briefs[0]!.id },
        data: { runId: run.id },
      })
      const recorded = await request(app)
        .post(api(`/delivery/runs/${run.id}/external-executions`))
        .set(SERVICE_HEADERS)
        .send({
          harness: 'claude-duet',
          model: 'example-model',
          briefId: briefs[0]!.id,
          pullRequestUrl: PULL,
          reportMarkdown: 'Opened the pull request.',
        })
      expect(recorded.status, recorded.text).toBe(201)
      expect(statuses(await read(handoff.id))).toEqual(['waiting', 'waiting'])
      const repositoryId = await repository(runIssue.id)

      await merge(repositoryId)

      const settled = await read(handoff.id)
      expect(statuses(settled)).toEqual(['finished', 'waiting'])
      expect(settled.items[0].pullRequestUrl).toBe(PULL)
    })

    it('releases an item another 876 worker starts on, not its own session', async () => {
      const { handoff, key } = await handOver(app, workspace, briefs)
      await agent('post', '/handoff/items/1/start', { key }).expect(200)
      expect(statuses(await read(handoff.id))).toEqual(['working', 'waiting'])

      const worker = await startWorker(briefs[1]!.id)

      expect(worker.status, worker.text).toBe(201)
      expect(statuses(await read(handoff.id))).toEqual(['working', 'released'])
    })

    it('releases an item whose Issue is canceled', async () => {
      const { handoff, key } = await handOver(app, workspace, briefs)
      await agent('post', '/handoff/items/1/start', { key }).expect(200)

      await move(issues[0]!, 'canceled')

      expect(statuses(await read(handoff.id))).toEqual(['released', 'waiting'])
      const { session } = await sessionOf(handoff.id, 1)
      expect(session.finishedAt).not.toBeNull()
      expect(session.issueClaims.every((claim) => claim.releasedAt)).toBe(true)
    })

    it('leaves an item as the agent last reported when nothing happened', async () => {
      const { handoff, key } = await handOver(app, workspace, briefs)
      await agent('post', '/handoff/items/1/blocked', {
        key,
        body: { message: 'No access' },
      }).expect(200)

      await move(issues[0]!, 'in-progress')
      await closeExpiredHandoffs()

      expect(await read(handoff.id)).toMatchObject({
        status: 'open',
        items: [
          { status: 'blocked', message: 'No access' },
          { status: 'waiting' },
        ],
      })
    })

    it('closes as finished when items finish by different routes', async () => {
      const third = await workspace.createPhaseBrief(plan, 3, 'Exports', [
        await workspace.createIssue(workspace.project, 'Exports'),
      ])
      const { handoff, key } = await handOver(app, workspace, [
        ...briefs,
        third,
      ])
      // The agent started item 1 and then went quiet; a person closed its Issue.
      await agent('post', '/handoff/items/1/start', { key }).expect(200)
      await move(issues[0]!, 'done')
      // Another worker took item 3.
      expect((await startWorker(third.id)).status).toBe(201)
      // The agent reported item 2 itself, which was the last open one.
      await agent('post', `/handoff/items/2/finish?pullRequest=${PULL}`, {
        key,
      }).expect(200)

      const closed = await read(handoff.id)
      expect(closed).toMatchObject({
        status: 'closed',
        closeReason: 'finished',
      })
      expect(statuses(closed)).toEqual(['finished', 'finished', 'released'])
      expect(
        closed.items.map(
          (item: { awaitingReview: boolean }) => item.awaitingReview
        )
      ).toEqual([false, true, false])
      const first = await sessionOf(handoff.id, 1)
      expect(first.session.finishedAt).not.toBeNull()
      expect(first.session.issueClaims.every((claim) => claim.releasedAt)).toBe(
        true
      )
      // Nothing of the handoff moved the Issue of the reported item to Done.
      expect(
        (await prisma.issue.findUniqueOrThrow({ where: { id: issues[1]!.id } }))
          .completedAt
      ).toBeNull()

      await merge(await repository(runIssue.id))
      const shipped = await read(handoff.id)
      expect(shipped.items[1].awaitingReview).toBe(false)
    })

    it('stops the key when the server closes the handoff, and keeps Issues', async () => {
      const { handoff, key } = await handOver(app, workspace, briefs)
      await move(issues[0]!, 'done')
      await move(issues[1]!, 'done')

      expect(await read(handoff.id)).toMatchObject({
        status: 'closed',
        closeReason: 'finished',
        key: { state: 'revoked' },
      })
      await agent('get', '/handoff', { key }).expect(401)
    })

    it('closes as closed when every item was released', async () => {
      const { handoff } = await handOver(app, workspace, briefs)

      await move(issues[0]!, 'canceled')
      await move(issues[1]!, 'canceled')

      expect(await read(handoff.id)).toMatchObject({
        status: 'closed',
        closeReason: 'closed',
      })
    })

    it('keeps a finished item finished when the agent reports late', async () => {
      const { handoff, key } = await handOver(app, workspace, briefs)
      await agent('post', '/handoff/items/1/start', { key }).expect(200)
      await move(issues[0]!, 'done')

      const progress = await agent('post', '/handoff/items/1/update', { key })
      expect(progress.body.error.code).toBe(
        'projects/work-handoff-item-finished'
      )
      await agent('post', `/handoff/items/1/finish?pullRequest=${PULL}`, {
        key,
        body: '# Report\n\nLate.\n',
      }).expect(200)

      const settled = await read(handoff.id)
      expect(statuses(settled)).toEqual(['finished', 'waiting'])
      expect(settled.items[0]).toMatchObject({
        pullRequestUrl: PULL,
        awaitingReview: false,
      })
      const { session } = await sessionOf(handoff.id, 1)
      expect(session.reports).toHaveLength(1)
      expect(session.reports[0]!.bodyMarkdown).toContain('Late.')
    })

    it('names the Issues the phase has now, including ones linked later', async () => {
      const { handoff } = await handOver(app, workspace, briefs)
      const later = await workspace.createIssue(workspace.project, 'Later')
      await prisma.planPhaseIssue.create({
        data: {
          tenantId: workspace.tenantId,
          phaseId: briefs[0]!.phaseId,
          issueId: later.id,
          createdAt: workspace.at + 10n,
        },
      })

      const { items } = await read(handoff.id)

      expect(items[0]).toMatchObject({
        issueKey: issues[0]!.identifier,
        issueKeys: [issues[0]!.identifier, later.identifier],
      })
    })

    it('repairs a handoff that missed an event in the scheduled job', async () => {
      const { handoff } = await handOver(app, workspace, briefs)
      // Written without the code that handles the change.
      await prisma.issue.updateMany({
        where: { id: { in: issues.map(({ id }) => id) } },
        data: {
          status: 'done',
          completedAt: workspace.at,
          workflowStateId: (
            await prisma.workflowState.findFirstOrThrow({
              where: { tenantId: workspace.tenantId, key: 'done' },
            })
          ).id,
        },
      })

      await closeExpiredHandoffs()

      expect(await read(handoff.id)).toMatchObject({
        status: 'closed',
        closeReason: 'finished',
      })
    })
  }
)
