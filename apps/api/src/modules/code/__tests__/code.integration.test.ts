import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { prisma, disconnectDb } from '../../../db/index.js'
import { generateId } from '../../../platform/ids.js'
import { createIssueFixture } from '../../../test/issue-fixture.js'
import { upsertDeploymentLinksForSha } from '../../development-links/development-links.repository.js'
import { recordCheckEvidence } from '../code.check-evidence.js'
import type { PullRequestSnapshot } from '../code.events.js'
import * as repository from '../code.repository.js'

const stamp = 1700000000n
const tenantId = 'code_db_test_tenant'
const otherTenantId = 'code_db_test_other'
const repositoryId = 'code_db_repo1'
const sha = (letter: string) => letter.repeat(40)

const snapshot = (
  overrides: Partial<PullRequestSnapshot> = {}
): PullRequestSnapshot => ({
  number: 7,
  url: 'https://github.com/org/repo/pull/7',
  title: 'PROJ-1 change',
  state: 'open',
  draft: false,
  authorLogin: 'author',
  authorIsBot: false,
  baseBranch: 'main',
  headBranch: 'proj-1',
  headSha: sha('a'),
  baseSha: sha('b'),
  mergeCommitSha: null,
  additions: 10,
  deletions: 2,
  changedFiles: 3,
  requestedReviewers: [],
  requestedTeams: [],
  mergeable: null,
  mergeableState: null,
  updatedAt: 1000,
  openedAt: 900,
  closedAt: null,
  mergedAt: null,
  ...overrides,
})
const reviewer = (login: string, bot = false) => ({
  login,
  githubUserId: login === 'bot' ? '9' : '1',
  bot,
})
const upsert = (value: PullRequestSnapshot, tenant = tenantId) =>
  repository.upsertPullRequest(tenant, repositoryId, value)
const load = (tenant = tenantId) =>
  prisma.codePullRequest.findUniqueOrThrow({
    where: {
      tenantId_repositoryId_number: {
        tenantId: tenant,
        repositoryId,
        number: 7,
      },
    },
  })
const check = (state: string, headSha = sha('a'), at = 2000, id = '1') =>
  repository.applyCheck(tenantId, repositoryId, [], {
    kind: 'check-run',
    externalId: id,
    name: `build-${id}`,
    headSha,
    state,
    observedAt: at,
  })

describe.runIf(process.env.PROJECTS_GITHUB_DB_TESTS === '1')(
  'Code domain real Postgres guarantees',
  () => {
    beforeAll(async () => {
      for (const id of [tenantId, otherTenantId])
        await prisma.tenant.create({
          data: {
            id,
            organizationId: `${id}_org`,
            createdAt: stamp,
            updatedAt: stamp,
          },
        })
      await prisma.repository.create({
        data: {
          id: repositoryId,
          tenantId,
          name: 'org/repo',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
    })
    beforeEach(async () => {
      await prisma.codePullRequest.deleteMany({ where: { tenantId } })
      await prisma.gitHubUserLink.deleteMany({ where: { tenantId } })
    })
    afterAll(async () => {
      for (const id of [tenantId, otherTenantId])
        await prisma.tenant.delete({ where: { id } })
      await disconnectDb()
    })

    it('keeps one row per repository and number under concurrent events', async () => {
      await Promise.all(
        Array.from({ length: 6 }, (_, index) =>
          upsert(snapshot({ updatedAt: 1000 + index }))
        )
      )
      expect(await prisma.codePullRequest.count({ where: { tenantId } })).toBe(
        1
      )
      expect((await load()).lastEventAt).toBe(1005n)
    })

    it('applies equal timestamps but never an older event', async () => {
      await upsert(snapshot({ updatedAt: 2000, title: 'newer' }))
      const stale = await upsert(snapshot({ updatedAt: 1999, title: 'older' }))
      expect(stale.applied).toBe(false)
      expect((await load()).title).toBe('newer')
      const equal = await upsert(snapshot({ updatedAt: 2000, title: 'same' }))
      expect(equal.applied).toBe(true)
      expect((await load()).title).toBe('same')
    })

    it('keeps merged sticky against later open or closed events', async () => {
      await upsert(
        snapshot({
          state: 'merged',
          updatedAt: 2000,
          mergedAt: 2000,
          mergeCommitSha: sha('c'),
        })
      )
      await upsert(snapshot({ state: 'open', updatedAt: 3000 }))
      const row = await load()
      expect(row.state).toBe('merged')
      expect(row.mergeCommitSha).toBe(sha('c'))
    })

    it('stores stats when present and keeps them when absent', async () => {
      await upsert(snapshot())
      await upsert(
        snapshot({
          updatedAt: 1100,
          additions: null,
          deletions: null,
          changedFiles: null,
        })
      )
      const row = await load()
      expect([row.additions, row.deletions, row.changedFiles]).toEqual([
        10, 2, 3,
      ])
    })

    it('never overwrites a known mergeable value with an absent one', async () => {
      await upsert(
        snapshot({ mergeable: true, mergeableState: 'clean', updatedAt: 1000 })
      )
      await upsert(snapshot({ updatedAt: 1100 }))
      const row = await load()
      expect([row.mergeable, row.mergeableState]).toEqual([true, 'clean'])
      await upsert(snapshot({ mergeableState: 'dirty', updatedAt: 1200 }))
      expect((await load()).mergeableState).toBe('dirty')
    })

    it('rolls up latest review per reviewer and lists bots without counting them', async () => {
      const { row } = await upsert(
        snapshot({
          requestedReviewers: [reviewer('ann'), reviewer('bot', true)],
          requestedTeams: ['core'],
        })
      )
      expect(row.reviewState).toBe('PENDING')
      const review = (
        login: string,
        state: string,
        at: number,
        id: string,
        bot = false
      ) =>
        repository.applyReview(tenantId, row.id, {
          login,
          githubUserId: '1',
          bot,
          state: state as 'APPROVED',
          reviewId: id,
          at,
        })
      expect((await review('ann', 'APPROVED', 1100, 'r1')).reviewState).toBe(
        'APPROVED'
      )
      expect((await review('ann', 'COMMENTED', 1200, 'r2')).reviewState).toBe(
        'APPROVED'
      )
      expect(
        (await review('ben', 'CHANGES_REQUESTED', 1300, 'r3')).reviewState
      ).toBe('MIXED')
      expect((await review('ben', 'APPROVED', 1250, 'r0')).reviewState).toBe(
        'MIXED'
      )
      expect((await review('ben', 'DISMISSED', 1400, 'r3')).reviewState).toBe(
        'APPROVED'
      )
      await review('bot', 'CHANGES_REQUESTED', 1500, 'r9', true)
      expect((await load()).reviewState).toBe('APPROVED')
      const reviewers = await prisma.codePullRequestReviewer.findMany({
        where: { pullRequestId: row.id },
        orderBy: { login: 'asc' },
      })
      expect(
        reviewers.map((entry) => [entry.login, entry.bot, entry.kind])
      ).toEqual([
        ['ann', false, 'user'],
        ['ben', false, 'user'],
        ['bot', true, 'user'],
        ['team:core', false, 'team'],
      ])
    })

    it('rolls up checks for the current head SHA only', async () => {
      await upsert(snapshot())
      await check('PASSING', sha('a'), 2000, '1')
      expect((await load()).checksState).toBe('PASSING')
      // A check for another SHA must not change the rollup.
      const other = await repository.applyCheck(tenantId, repositoryId, [7], {
        kind: 'check-run',
        externalId: '2',
        name: 'stale',
        headSha: sha('z'),
        state: 'FAILING',
        observedAt: 2100,
      })
      expect(other[0]?.checksState).toBe('PASSING')
      expect((await load()).checksFailed).toBe(0)
      await check('FAILING', sha('a'), 2200, '3')
      let row = await load()
      expect([row.checksState, row.checksTotal, row.checksFailed]).toEqual([
        'FAILING',
        2,
        1,
      ])
      expect(row.checksHeadSha).toBe(sha('a'))
      expect(row.checksDetail).toEqual([
        { name: 'build-3', status: 'failing', url: null },
      ])
      // A new head resets the rollup: green checks of the old SHA never count.
      await upsert(snapshot({ headSha: sha('d'), updatedAt: 1500 }))
      row = await load()
      expect([row.checksState, row.checksTotal]).toEqual(['UNKNOWN', 0])
      expect(row.checksHeadSha).toBe(sha('d'))
    })

    it('does not let a delayed in-progress event undo a completed check', async () => {
      await upsert(snapshot())
      await check('PASSING', sha('a'), 2000)
      await check('PENDING', sha('a'), 2000)
      await check('PENDING', sha('a'), 1900)
      expect((await load()).checksState).toBe('PASSING')
    })

    it('counts distinct comment ids and tracks the latest activity', async () => {
      await upsert(snapshot())
      const comment = (
        id: string,
        action: 'created' | 'deleted' | 'edited',
        at: number
      ) =>
        repository.applyComment(tenantId, repositoryId, 7, {
          commentId: id,
          action,
          at,
        })
      await comment('1', 'created', 3000)
      await comment('1', 'created', 3000)
      await comment('2', 'created', 3100)
      expect((await load()).commentCount).toBe(2)
      await comment('1', 'deleted', 3200)
      const row = await load()
      expect(row.commentCount).toBe(1)
      expect(row.latestActivityAt).toBe(3200n)
    })

    it('attaches previews by head SHA only and keeps them tenant scoped', async () => {
      await upsert(snapshot())
      const preview = (headSha: string, at: number) =>
        repository.applyPreview(tenantId, repositoryId, {
          headSha,
          provider: 'vercel',
          environment: 'Preview',
          url: 'https://x.vercel.app',
          state: 'success',
          at,
        })
      expect(await preview(sha('f'), 3000)).toBe(0)
      expect(await preview(sha('a'), 3000)).toBe(1)
      const detail = await repository.getPullRequestDetail(
        tenantId,
        repositoryId,
        7
      )
      expect(detail?.previews).toHaveLength(1)
      expect(
        await repository.getPullRequestDetail(otherTenantId, repositoryId, 7)
      ).toBeNull()
    })

    it('deduplicates replayed deliveries, admits one worker and purges after 30 days', async () => {
      const id = 'code-db-delivery'
      await Promise.all(
        Array.from({ length: 4 }, () =>
          repository.enqueueWebhook(id, '7', '88', '900')
        )
      )
      const claims = await Promise.all(
        Array.from({ length: 4 }, () => repository.claimWebhook(id))
      )
      expect(claims.filter(Boolean)).toHaveLength(1)
      await repository.completeWebhook(id)
      await repository.enqueueWebhook(id, '7', '88', '900')
      const row = await prisma.gitHubWebhookReceipt.findUniqueOrThrow({
        where: { deliveryId: id },
      })
      expect(row.status).toBe('processed')
      const far = Number(row.createdAt) + 31 * 24 * 60 * 60
      expect(
        (await repository.purgeReceipts(far)).deleted
      ).toBeGreaterThanOrEqual(1)
      expect(
        await prisma.gitHubWebhookReceipt.findUnique({
          where: { deliveryId: id },
        })
      ).toBeNull()
    })

    it('enforces one link per user and per GitHub account in a tenant', async () => {
      const link = (userId: string, githubUserId: string, tenant = tenantId) =>
        repository.createUserLink({
          tenantId: tenant,
          userId,
          githubUserId,
          githubLogin: `gh${githubUserId}`,
          createdBy: 'admin',
        })
      await link('u1', '100')
      await expect(link('u1', '101')).rejects.toMatchObject({ code: 'P2002' })
      await expect(link('u2', '100')).rejects.toMatchObject({ code: 'P2002' })
      await link('u1', '100', otherTenantId)
      expect(
        (await repository.findUserLinkByGitHubId(tenantId, '100'))?.userId
      ).toBe('u1')
      expect(
        await repository.findUserLinkByGitHubId(tenantId, '999')
      ).toBeNull()
      await prisma.gitHubUserLink.deleteMany({
        where: { tenantId: otherTenantId },
      })
    })

    it('records GitHub check evidence (kind=github-checks) and GitHub deployment link states against live CHECK constraints', async () => {
      const projectId = generateId('project')
      const issueId = generateId('issue')
      const runId = generateId('run')
      await prisma.project.create({
        data: {
          id: projectId,
          tenantId,
          name: 'Code Checks',
          key: 'CCHK',
          slug: `code-checks-${projectId}`,
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await createIssueFixture({
        data: {
          id: issueId,
          tenantId,
          projectId,
          number: 1,
          identifier: 'CCHK-1',
          title: 'PR with checks and deployment',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await prisma.run.create({
        data: {
          id: runId,
          tenantId,
          projectId,
          issueId,
          number: 1,
          title: 'Code check run',
          status: 'implementing',
          targets: [],
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      const { row: pr } = await upsert(snapshot())
      await prisma.workItemDevelopmentLink.create({
        data: {
          id: generateId('developmentLink'),
          tenantId,
          workItemId: issueId,
          kind: 'pull-request',
          url: pr.url,
          label: pr.title ?? 'PR #7',
          externalId: '7',
          state: 'open',
          runId,
          repositoryId,
          codePullRequestId: pr.id,
          createdAt: stamp,
          updatedAt: stamp,
        },
      })

      const recorded = await recordCheckEvidence({
        id: pr.id,
        tenantId,
        url: pr.url,
        checksState: 'PASSING',
        checksHeadSha: sha('a'),
        checksTotal: 3,
        checksFailed: 0,
      })
      expect(recorded).toBe(1)
      const verification = await prisma.verification.findFirstOrThrow({
        where: { tenantId, runId, kind: 'github-checks' },
      })
      expect(verification.status).toBe('passed')

      const inProgressCount = await upsertDeploymentLinksForSha({
        idFactory: () => generateId('developmentLink'),
        tenantId,
        repositoryId,
        fullName: 'org/repo',
        deploymentId: '101',
        sha: sha('a'),
        environment: 'production',
        state: 'in_progress',
        provider: 'vercel',
        url: 'https://app.vercel.app',
        observedAt: 2000,
        now: stamp,
      })
      expect(inProgressCount).toBe(1)

      const successCount = await upsertDeploymentLinksForSha({
        idFactory: () => generateId('developmentLink'),
        tenantId,
        repositoryId,
        fullName: 'org/repo',
        deploymentId: '102',
        sha: sha('a'),
        environment: 'production',
        state: 'success',
        provider: 'vercel',
        url: 'https://app.vercel.app',
        observedAt: 2001,
        now: stamp,
      })
      expect(successCount).toBe(1)
      const deploymentLink =
        await prisma.workItemDevelopmentLink.findFirstOrThrow({
          where: { tenantId, workItemId: issueId, kind: 'deployment' },
        })
      expect(deploymentLink.state).toBe('success')
    })
  }
)
