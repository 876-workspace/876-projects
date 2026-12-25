import { randomInt } from 'node:crypto'
import type { OutsidePullRequest } from '@876/projects/contracts'
import request from 'supertest'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../../../application.js'
import { disconnectDb, prisma } from '../../../db/index.js'
import { generateId } from '../../../platform/ids.js'
import { ingestGitHubEvent } from '../../code/code.ingress.js'
import { processPendingWebhooks } from '../../code/code.processor.js'
import { listOutsidePullRequests } from '../work-handoffs.outside-service.js'
import { handOver } from './agent-fixture.js'
import { createWorkspace, SERVICE_HEADERS, type Workspace } from './fixture.js'

const OPENED = '2026-12-01T10:00:00Z'
const sha = (letter: string) => letter.repeat(40)

type Pull = {
  number: number
  branch?: string
  title?: string
  body?: string
  draft?: boolean
  at?: string
  action?: string
  merged?: boolean
  state?: 'open' | 'closed'
}

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'outside pull requests (real Postgres)',
  () => {
    const app = createApp()
    let workspace: Workspace
    let fullName: string
    let repositoryId: string
    let installation: number
    let githubRepository: number

    beforeEach(async () => {
      workspace = await createWorkspace()
      const { tenantId, at } = workspace
      const stamps = { createdAt: at, updatedAt: at }
      installation = randomInt(1, 2_000_000_000)
      githubRepository = randomInt(1, 2_000_000_000)
      fullName = `example/outside-${githubRepository}`
      repositoryId = generateId('repository')
      await prisma.repository.create({
        data: {
          id: repositoryId,
          tenantId,
          name: fullName,
          url: `https://github.com/${fullName}`,
          defaultBranch: 'main',
          ...stamps,
        },
      })
      await prisma.gitHubWorkspaceInstallation.create({
        data: {
          installationId: String(installation),
          tenantId,
          accountId: '1',
          accountLogin: 'example',
          createdAt: at,
        },
      })
      await prisma.gitHubRepositoryConnection.create({
        data: {
          repositoryId,
          tenantId,
          installationId: String(installation),
          githubRepositoryId: String(githubRepository),
          fullName,
          defaultBranch: 'main',
          ...stamps,
        },
      })
      await prisma.projectRepository.create({
        data: {
          id: generateId('project'),
          tenantId,
          projectId: workspace.project.id,
          repositoryId,
          ...stamps,
        },
      })
    })
    afterAll(() => disconnectDb())

    const url = (number: number) =>
      `https://github.com/${fullName}/pull/${number}`
    const api = (path: string) =>
      `/v1/organizations/${workspace.organizationId}${path}`
    const envelope = () => ({
      installation: { id: installation },
      repository: { id: githubRepository, full_name: fullName },
    })

    async function deliver(
      event: 'pull_request' | 'push',
      payload: object
    ): Promise<void> {
      const deliveryId = generateId('repository')
      expect(
        await ingestGitHubEvent(event, deliveryId, {
          ...envelope(),
          ...payload,
        })
      ).toBe('queued')
      // One pass takes a few receipts, and other files may have left some.
      while (await processPendingWebhooks()) continue
      expect(
        await prisma.gitHubWebhookReceipt.findUnique({ where: { deliveryId } })
      ).toMatchObject({ status: 'processed' })
    }

    function pullRequest(pull: Pull) {
      const at = pull.at ?? OPENED
      return deliver('pull_request', {
        action: pull.action ?? 'opened',
        pull_request: {
          number: pull.number,
          html_url: url(pull.number),
          title: pull.title ?? 'Change something',
          body: pull.body ?? '',
          state: pull.state ?? 'open',
          draft: pull.draft ?? false,
          merged: pull.merged ?? false,
          ...(pull.merged
            ? { merged_at: at, closed_at: at, merge_commit_sha: sha('c') }
            : {}),
          created_at: OPENED,
          updated_at: at,
          head: { sha: sha('a'), ref: pull.branch ?? `work/${pull.number}` },
          base: { sha: sha('b'), ref: 'main' },
        },
      })
    }

    const push = (branch: string, message: string) =>
      deliver('push', {
        ref: `refs/heads/${branch}`,
        deleted: false,
        commits: [
          {
            id: sha('d'),
            url: `https://github.com/${fullName}/commit/${sha('d')}`,
            message,
          },
        ],
      })

    async function outside(): Promise<OutsidePullRequest[]> {
      const response = await request(app)
        .get(`${workspace.base}/outside`)
        .set(SERVICE_HEADERS)
      expect(response.status, response.text).toBe(200)
      return response.body.data.data
    }
    const numbers = async () =>
      (await outside()).map(({ number }) => number).sort((a, b) => a - b)
    const only = async () => {
      const rows = await outside()
      expect(rows).toHaveLength(1)
      return rows[0]!
    }
    const identify = (body: object) =>
      request(app)
        .post(`${workspace.base}/outside/identify`)
        .set(SERVICE_HEADERS)
        .send(body)

    /** A Run on an Issue, with one 876 session on it. */
    async function worker() {
      const issue = await workspace.createIssue(workspace.project, 'Worker')
      const run = await workspace.createRun(workspace.project, issue)
      const response = await request(app)
        .post(api(`/delivery/runs/${run.id}/executions`))
        .set(SERVICE_HEADERS)
        .send({ role: 'orchestrator' })
      expect(response.status, response.text).toBe(201)
      return { issue, run, executionId: response.body.data.id as string }
    }
    const link = async (
      issueId: string,
      number: number,
      extra: object = {}
    ) => {
      const response = await request(app)
        .post(api(`/issues/${issueId}/development-links`))
        .set(SERVICE_HEADERS)
        .send({
          kind: 'pull-request',
          url: url(number),
          repositoryId,
          ...extra,
        })
      expect(response.status, response.text).toBe(201)
    }

    it('leaves out every pull request 876 made', async () => {
      const session = await worker()
      await prisma.run.update({
        where: { id: session.run.id },
        data: { workingBranch: 'feature/integration' },
      })
      const at = BigInt(Date.parse(OPENED) / 1000)
      await prisma.issueClaim.create({
        data: {
          id: generateId('issue'),
          tenantId: workspace.tenantId,
          projectId: workspace.project.id,
          issueId: session.issue.id,
          runId: session.run.id,
          executionId: session.executionId,
          scopePaths: [],
          repository: `github.com/${fullName}`,
          branch: 'feature/claimed',
          startedAt: at - 60n,
          lastHeartbeatAt: at,
          createdAt: at,
          updatedAt: at,
        },
      })
      await pullRequest({ number: 1 })
      await pullRequest({ number: 2, branch: 'eight76/agex_abc' })
      await pullRequest({ number: 3, branch: 'feature/integration' })
      await pullRequest({ number: 4, branch: 'feature/claimed' })
      await pullRequest({ number: 5 })
      await link(session.issue.id, 5, { executionId: session.executionId })

      expect(await numbers()).toEqual([1])
      expect(await only()).toMatchObject({
        url: url(1),
        repository: fullName,
        agent: 'cloud-agent',
        agentName: 'Cloud agent',
        model: null,
        agentSource: 'unknown',
        draft: false,
        reviewState: 'NONE',
        checksState: 'UNKNOWN',
        openedAt: Date.parse(OPENED) / 1000,
        handoffId: null,
      })
    })

    it('keeps a branch a session reached after the pull request opened', async () => {
      const session = await worker()
      const at = BigInt(Date.parse(OPENED) / 1000)
      await pullRequest({ number: 1, branch: 'cloud/work' })
      await prisma.issueClaim.create({
        data: {
          id: generateId('issue'),
          tenantId: workspace.tenantId,
          projectId: workspace.project.id,
          issueId: session.issue.id,
          runId: session.run.id,
          executionId: session.executionId,
          scopePaths: [],
          repository: fullName,
          branch: 'cloud/work',
          startedAt: at + 3600n,
          lastHeartbeatAt: at,
          createdAt: at,
          updatedAt: at,
        },
      })

      expect(await numbers()).toEqual([1])
    })

    it('drops a pull request once a session links it', async () => {
      const session = await worker()
      await pullRequest({ number: 1 })
      expect(await numbers()).toEqual([1])

      await link(session.issue.id, 1, { executionId: session.executionId })

      expect(await numbers()).toEqual([])
    })

    it('drops a pull request when it merges or closes', async () => {
      await pullRequest({ number: 1 })
      await pullRequest({ number: 2 })
      const later = { at: '2026-12-02T10:00:00Z', action: 'closed' }
      await pullRequest({
        number: 1,
        ...later,
        state: 'closed',
        merged: true,
      })
      await pullRequest({ number: 2, ...later, state: 'closed' })

      expect(await numbers()).toEqual([])
    })

    it('takes Issues from keys, never from prose', async () => {
      const issue = (title: string) =>
        workspace.createIssue(workspace.project, title)
      const titled = await issue('Titled')
      const branched = await issue('Branched')
      const listed = await issue('Listed')
      const mentioned = await issue('Mentioned')
      const linked = await issue('Linked')
      await pullRequest({
        number: 1,
        title: `${titled.identifier} change`,
        branch: `cloud/${branched.identifier.toLowerCase()}`,
        body: `Issues: ${listed.identifier}\n\nLike ${mentioned.identifier} before.`,
      })

      expect((await only()).issueKeys.sort()).toEqual(
        [titled, branched, listed].map((row) => row.identifier).sort()
      )

      // Without any link the title, the branch and that line still say.
      await prisma.workItemDevelopmentLink.deleteMany({
        where: { tenantId: workspace.tenantId },
      })
      expect((await only()).issueKeys).toHaveLength(3)

      await link(linked.id, 1)
      expect((await only()).issueKeys).toEqual([linked.identifier])
    })

    it('names the agent from a body line and stores only that line', async () => {
      await pullRequest({
        number: 1,
        body: 'Secret plan.\n\nWe considered Codex cloud.\n\n🤖 Generated with [Claude Duet](https://example.com)',
      })

      expect(await only()).toMatchObject({
        agent: 'claude-duet',
        model: 'claude-opus-5-6',
        agentSource: 'mark',
      })
      const stored = await prisma.codePullRequest.findFirstOrThrow({
        where: { tenantId: workspace.tenantId },
      })
      expect(stored.bodyAgentEvidence).toBe(
        '🤖 Generated with [Claude Duet](https://example.com)'
      )
      const receipts = await prisma.gitHubWebhookReceipt.findMany({
        where: { installationId: String(installation) },
      })
      expect(JSON.stringify(receipts.map((row) => row.payload))).not.toContain(
        'Secret plan'
      )
    })

    it('names the agent from a commit trailer pushed before the pull request', async () => {
      await push(
        'cloud/work',
        'fix: a thing\n\nCo-Authored-By: Grok Bot <bot@example.com>'
      )
      await pullRequest({ number: 1, branch: 'cloud/work' })

      expect(await only()).toMatchObject({
        agent: 'grok-bot',
        agentSource: 'mark',
      })
    })

    it('keeps a name set by hand through later events', async () => {
      await pullRequest({ number: 1, body: 'Generated with Claude Duet' })
      const response = await identify({
        pullRequestUrl: url(1),
        agent: 'codex-cloud',
        model: 'example-model',
      })
      expect(response.status, response.text).toBe(200)
      expect(response.body.data).toMatchObject({
        agent: 'codex-cloud',
        model: 'example-model',
        agentSource: 'set',
      })

      await pullRequest({
        number: 1,
        action: 'edited',
        at: '2026-12-02T10:00:00Z',
        body: 'Generated with Grok Bot',
      })

      expect(await only()).toMatchObject({
        agent: 'codex-cloud',
        model: 'example-model',
        agentSource: 'set',
      })
    })

    it('names the agent from a record made by hand', async () => {
      const session = await worker()
      await pullRequest({ number: 1 })
      const response = await request(app)
        .post(api(`/delivery/runs/${session.run.id}/external-executions`))
        .set(SERVICE_HEADERS)
        .send({
          harness: 'grok-bot',
          model: 'example-model',
          issueId: session.issue.id,
          pullRequestUrl: url(1),
          reportMarkdown: 'Opened it.',
        })
      expect(response.status, response.text).toBe(201)

      expect(await only()).toMatchObject({
        agent: 'grok-bot',
        model: 'example-model',
        agentSource: 'set',
      })
    })

    it('links the Issue a person names, and merging moves it', async () => {
      const issue = await workspace.createIssue(workspace.project, 'Named')
      await pullRequest({ number: 1 })

      const response = await identify({
        pullRequestUrl: url(1),
        agent: 'codex-cloud',
        issue: issue.identifier,
      })
      expect(response.status, response.text).toBe(200)
      expect(response.body.data.issueKeys).toEqual([issue.identifier])

      await pullRequest({
        number: 1,
        action: 'closed',
        at: '2026-12-02T10:00:00Z',
        state: 'closed',
        merged: true,
      })

      expect(
        await prisma.workItemDevelopmentLink.findFirstOrThrow({
          where: { workItemId: issue.id },
        })
      ).toMatchObject({
        tier: 'closing',
        referenceSource: 'manual',
        state: 'merged',
      })
    })

    it('refuses to identify a pull request it does not have', async () => {
      const response = await identify({
        pullRequestUrl: url(99),
        agent: 'codex-cloud',
      })

      expect(response.status, response.text).toBe(404)
      expect(response.body.error.code).toBe(
        'projects/github-pull-request-not-found'
      )
    })

    it('leaves out a repository linked to no readable project', async () => {
      const hidden = await workspace.createProject('private')
      await pullRequest({ number: 1 })
      const read = async (readable: string[]) =>
        (
          await listOutsidePullRequests(
            workspace.organizationId,
            {},
            new Set(readable)
          )
        ).data!.items

      expect(await read([hidden.id])).toEqual([])
      expect(await read([workspace.project.id])).toHaveLength(1)
    })

    it('puts a pull request on the open handoff that owns it', async () => {
      const plan = await workspace.createPlan(workspace.project, 'Cloud work')
      const issues = [
        await workspace.createIssue(workspace.project, 'Records'),
        await workspace.createIssue(workspace.project, 'Routes'),
      ]
      const briefs = [
        await workspace.createPhaseBrief(plan, 1, 'Records', [issues[0]!]),
        await workspace.createPhaseBrief(plan, 2, 'Routes', [issues[1]!]),
      ]
      const { handoff } = await handOver(app, workspace, briefs, {
        harness: 'codex-cloud',
      })
      await pullRequest({ number: 1, title: `${issues[1]!.identifier} routes` })
      // Another product says it did this one, so it is not the handoff's.
      await pullRequest({
        number: 2,
        title: `${issues[0]!.identifier} records`,
        body: 'Generated with Grok Bot',
      })

      const rows = await outside()
      expect(rows.find((row) => row.number === 1)).toMatchObject({
        agent: 'codex-cloud',
        model: 'example-model',
        agentSource: 'handoff',
        handoffId: handoff.id,
        handoffPosition: 2,
      })
      expect(rows.find((row) => row.number === 2)).toMatchObject({
        agent: 'grok-bot',
        handoffId: null,
      })

      await prisma.workHandoffItem.updateMany({
        where: { handoffId: handoff.id, position: 1 },
        data: { pullRequestUrl: url(2) },
      })
      expect((await outside()).find((row) => row.number === 2)).toMatchObject({
        handoffId: handoff.id,
        handoffPosition: 1,
      })
    })
  }
)
