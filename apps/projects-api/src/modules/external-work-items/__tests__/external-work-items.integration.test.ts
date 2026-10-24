import { createIssueFixture } from '../../../test/issue-fixture.js'
import { beforeAll, beforeEach, afterAll, describe, expect, it } from 'vitest'
import { isProjectsError } from '../../../http/errors.js'
import { formalIssueDocumentSchema } from '@876/projects/formal-issue'
import { prisma, disconnectDb } from '../../../db/index.js'
import * as repository from '../external-work-items.repository.js'
import * as issues from '../../issues/issues.repository.js'
const stamp = 1700000000n
const tenantId = 'github_db_test_tenant'
const document = formalIssueDocumentSchema.parse({
  type: 'feature',
  title: 'Add exports',
  summary: 'Export invoices.',
})
const remote = {
  provider: 'github' as const,
  externalId: '900',
  number: 42,
  nodeId: 'node900',
  repositoryId: '88',
  repository: 'org/repo',
  title: document.title,
  body: 'Formal',
  state: 'open' as const,
  type: 'Feature',
  typeId: 't1',
  url: 'https://github.com/org/repo/issues/42',
  updatedAt: 1700000000,
  labels: [],
}
const attach = async (
  workItemId = 'github_db_issue1',
  repositoryId = 'github_db_repo1',
  externalId = '900'
) => {
  const result = await repository.attach({
    tenantId,
    workItemId,
    repositoryId,
    remote: { ...remote, externalId },
    origin: 'linked-existing',
    actorUserId: 'actor1',
  })
  if (isProjectsError(result)) throw new Error(result.code)
  return result
}
describe.runIf(process.env.PROJECTS_GITHUB_DB_TESTS === '1')(
  'external relationship real Postgres guarantees',
  () => {
    beforeAll(async () => {
      await prisma.tenant.create({
        data: {
          id: tenantId,
          organizationId: 'github_db_test_org',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await prisma.project.create({
        data: {
          id: 'github_db_project',
          tenantId,
          name: 'GitHub test',
          key: 'GHTEST',
          slug: 'github-test',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      for (let index = 1; index <= 2; index++) {
        await createIssueFixture({
          data: {
            id: `github_db_issue${index}`,
            tenantId,
            projectId: 'github_db_project',
            number: index,
            identifier: `GHTEST-${index}`,
            title: document.title,
            status: 'in-progress',
            createdAt: stamp,
            updatedAt: stamp,
          },
        })
        await prisma.repository.create({
          data: {
            id: `github_db_repo${index}`,
            tenantId,
            name: `org/repo${index}`,
            createdAt: stamp,
            updatedAt: stamp,
          },
        })
      }
    })
    beforeEach(async () => {
      await prisma.externalWorkItemLink.deleteMany({ where: { tenantId } })
      await prisma.externalPublication.deleteMany({ where: { tenantId } })
      await prisma.issueEvent.deleteMany({ where: { tenantId } })
      await prisma.gitHubWebhookReceipt.deleteMany({
        where: { deliveryId: 'github-db-delivery' },
      })
    })
    afterAll(async () => {
      await prisma.externalWorkItemLink.deleteMany({ where: { tenantId } })
      await prisma.externalPublication.deleteMany({ where: { tenantId } })
      await prisma.tenant.delete({ where: { id: tenantId } })
      await prisma.gitHubWebhookReceipt.deleteMany({
        where: { deliveryId: 'github-db-delivery' },
      })
      await disconnectDb()
    })
    it('gives concurrent publication reservations one stable token and one creator', async () => {
      const reservations = await Promise.all(
        Array.from({ length: 8 }, () =>
          repository.reserve(
            tenantId,
            'github_db_issue1',
            'github_db_repo1',
            document
          )
        )
      )
      expect(new Set(reservations.map((row) => row.token)).size).toBe(1)
      const claims = await Promise.all(
        reservations.map((row) => repository.claim(row.id, tenantId, document))
      )
      expect(claims.filter(Boolean)).toHaveLength(1)
    })
    it('attaches concurrent exact retries once with one activity event', async () => {
      const links = await Promise.all(Array.from({ length: 5 }, () => attach()))
      expect(new Set(links.map((link) => link.id)).size).toBe(1)
      expect(await prisma.issueEvent.count({ where: { tenantId } })).toBe(1)
    })
    it('rejects external identity already mapped to a different work item', async () => {
      await attach()
      const result = await repository.attach({
        tenantId,
        workItemId: 'github_db_issue2',
        repositoryId: 'github_db_repo1',
        remote,
        origin: 'linked-existing',
        actorUserId: 'actor1',
      })
      expect(result).toMatchObject({
        code: 'projects/github-external-issue-already-linked',
      })
    })
    it('supports equal issue numbers in multiple repositories', async () => {
      await attach()
      await attach('github_db_issue1', 'github_db_repo2', '901')
      expect(await repository.list(tenantId, 'github_db_issue1')).toHaveLength(
        2
      )
    })
    it('filters GitHub open/closed/linked status without changing internal lifecycle', async () => {
      const row = await attach()
      await repository.updateSnapshot(tenantId, row.workItemId, row.id, {
        ...remote,
        state: 'closed',
      })
      expect(
        await issues.count(tenantId, {
          github: 'closed',
          includeDeleted: false,
        })
      ).toBe(1)
      expect(
        await issues.count(tenantId, {
          github: 'not-linked',
          includeDeleted: false,
        })
      ).toBe(1)
      expect(
        (
          await prisma.issue.findUniqueOrThrow({
            where: { id: row.workItemId },
          })
        ).status
      ).toBe('in-progress')
    })
    it('serializes competing refreshes so stale snapshots cannot overwrite newer metadata', async () => {
      const row = await attach()
      await Promise.all([
        repository.updateSnapshot(tenantId, row.workItemId, row.id, {
          ...remote,
          updatedAt: 1700000200,
          state: 'closed',
        }),
        repository.updateSnapshot(tenantId, row.workItemId, row.id, {
          ...remote,
          updatedAt: 1700000100,
          state: 'open',
        }),
      ])
      expect(
        (await repository.get(tenantId, row.workItemId, row.id))?.externalState
      ).toBe('closed')
    })
    it('isolates tenant reads and preserves reservation after unlink', async () => {
      const reservation = await repository.reserve(
        tenantId,
        'github_db_issue1',
        'github_db_repo1',
        document
      )
      const row = await attach()
      expect(await repository.get('other', row.workItemId, row.id)).toBeNull()
      await repository.unlink(tenantId, row.workItemId, row.id, 'actor1')
      expect(
        await prisma.externalPublication.findUnique({
          where: { id: reservation.id },
        })
      ).not.toBeNull()
      expect(await repository.list(tenantId, row.workItemId)).toHaveLength(0)
    })
    it('rolls back the relationship when reservation finalization fails', async () => {
      const reservation = await repository.reserve(
        tenantId,
        'github_db_issue1',
        'github_db_repo1',
        document
      )
      await expect(
        repository.attach({
          tenantId,
          workItemId: 'github_db_issue1',
          repositoryId: 'github_db_repo1',
          remote,
          origin: 'published-by-projects',
          publicationId: 'missing-reservation',
        })
      ).rejects.toThrow()
      expect(await repository.list(tenantId, 'github_db_issue1')).toHaveLength(
        0
      )
      expect(
        (
          await prisma.externalPublication.findUniqueOrThrow({
            where: { id: reservation.id },
          })
        ).status
      ).toBe('reserved')
      expect(await prisma.issueEvent.count({ where: { tenantId } })).toBe(0)
    })
    it('deduplicates delivered events and admits one concurrent worker', async () => {
      await Promise.all(
        Array.from({ length: 4 }, () =>
          repository.enqueueWebhook('github-db-delivery', '7', '88', '900')
        )
      )
      const claims = await Promise.all(
        Array.from({ length: 4 }, () =>
          repository.claimWebhook('github-db-delivery')
        )
      )
      expect(claims.filter(Boolean)).toHaveLength(1)
      await repository.completeWebhook('github-db-delivery')
      await repository.enqueueWebhook('github-db-delivery', '7', '88', '900')
      expect(
        (
          await prisma.gitHubWebhookReceipt.findUniqueOrThrow({
            where: { deliveryId: 'github-db-delivery' },
          })
        ).status
      ).toBe('processed')
    })
  }
)
