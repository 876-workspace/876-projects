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
import { prisma, disconnectDb } from '../../../db/index.js'
import { generateId } from '../../../platform/ids.js'
import { checkUnits, writeUnits } from '../docs.units.js'
import type { DocsWriteUnitsInput } from '@876/projects/contracts'
import * as preferences from '../../preferences/index.js'
import { retrieveDetail, search } from '../docs.reads.js'
import { getProjectConfig } from '../docs.project-config.js'
import { upsertPolicyRow } from '../docs.policy.repository.js'
import { approvePending } from '../docs.approval.repository.js'
import { getProjectDocsReadiness } from '../../projects/project-docs.service.js'
import { getProjectProgress } from '../../projects/project-progress.service.js'
import { listDraftsForRun } from '../docs.merge.repository.js'

describe.runIf(process.env.PROJECTS_DOCS_DB_TESTS === '1')(
  'documentation units persistence',
  () => {
    let tenantId: string, projectId: string, organizationId: string
    const now = BigInt(Math.floor(Date.now() / 1000))
    beforeEach(async () => {
      vi.spyOn(preferences, 'resolveForProject').mockResolvedValue({
        data: [],
        error: null,
      })
      tenantId = generateId('tenant')
      projectId = generateId('project')
      organizationId = `units-${randomUUID()}`
      await prisma.tenant.create({
        data: { id: tenantId, organizationId, createdAt: now, updatedAt: now },
      })
      await prisma.project.create({
        data: {
          id: projectId,
          tenantId,
          key: 'UNIT',
          slug: organizationId,
          name: 'Units',
          createdAt: now,
          updatedAt: now,
        },
      })
    })
    afterEach(async () => {
      vi.restoreAllMocks()
      await prisma.tenant.delete({ where: { id: tenantId } })
    })
    afterAll(disconnectDb)
    const unit = {
      unitKey: 'endpoint:apps/api/users',
      kind: 'endpoint' as const,
      title: 'List users',
      summary: 'Lists project users.',
      fields: { method: 'GET', path: '/users' },
      sections: [
        {
          heading: 'Request',
          markdown: 'Returns the users visible to the caller.',
        },
      ],
      sources: [{ path: 'apps/api/routes/users.ts', hash: '1234567890abcdef' }],
      confidence: 'observed' as const,
    }
    it('publishes two draft units immediately and counts both current by default', async () => {
      const result = await writeUnits(organizationId, projectId, {
        batchId: 'default-approval',
        units: [unit, { ...unit, unitKey: 'endpoint:apps/api/teams' }],
      })
      expect(result.error).toBeNull()
      const ids = result.data!.published.map((entry) => entry.pageId)
      const pages = await prisma.docsPage.findMany({
        where: { id: { in: ids } },
      })
      expect(pages).toHaveLength(2)
      for (const entry of result.data!.published) {
        expect(entry.status).toBe('published')
        expect(
          pages.find((page) => page.id === entry.pageId)?.publishedRevisionId
        ).toBe(entry.revisionId)
      }
      expect(
        pages.every(
          (page) =>
            page.unitStatus === 'draft' && page.publishedRevisionId !== null
        )
      ).toBe(true)
      const readiness = (await getProjectDocsReadiness(tenantId, projectId))
        .data!
      expect(readiness.approvalEnabled).toBe(false)
      expect(readiness.counts.current).toBe(2)
      expect(
        readiness.rows
          .filter((row) => ids.includes(row.id))
          .every(
            (row) =>
              row.readiness === 'current' && row.readinessLabel === 'Up to date'
          )
      ).toBe(true)
      expect(
        (await getProjectProgress(tenantId, projectId))?.documentation.current
      ).toBe(2)
    })
    const endpoint = {
      ...unit,
      fields: {
        method: 'GET',
        path: '/users',
        auth: 'Bearer token',
        permissions: ['users.read'],
        dataScope: 'Users in the current project',
        params: [],
        requestBody: 'No request body',
        responses: { '200': { users: 'User[]' } },
        errors: ['401 for an invalid token'],
        sideEffects: [],
      },
    }
    it('keeps readers and search on published content until approval, replacing pending revisions', async () => {
      const first = await writeUnits(organizationId, projectId, {
        batchId: 'published-first',
        units: [endpoint],
      })
      const pageId = first.data!.published[0]!.pageId
      const old = await prisma.docsPage.findUniqueOrThrow({
        where: { id: pageId },
      })
      await upsertPolicyRow(
        tenantId,
        projectId,
        { publishing: { requireReview: true } },
        null
      )
      const update = {
        ...endpoint,
        sections: [
          {
            heading: 'Request',
            markdown: 'ApprovalSecretBody describes the updated interface.',
          },
        ],
      }
      const pending = await writeUnits(organizationId, projectId, {
        batchId: 'pending',
        units: [update, { ...endpoint, unitKey: 'endpoint:apps/api/teams' }],
      })
      expect(
        pending.data?.published.every(
          (entry) => entry.status === 'awaiting-approval'
        )
      ).toBe(true)
      const newPageId = pending.data!.published[1]!.pageId
      const pendingRevision = await prisma.docsRevision.findUniqueOrThrow({
        where: { id: pending.data!.published[1]!.revisionId },
      })
      expect(pendingRevision).toMatchObject({
        pageId: newPageId,
        state: 'draft',
        awaitingApproval: true,
      })
      expect(
        (await prisma.docsPage.findUniqueOrThrow({ where: { id: newPageId } }))
          .publishedRevisionId
      ).toBeNull()
      expect(
        (await retrieveDetail(organizationId, projectId, newPageId)).error?.code
      ).toBe('projects/docs-page-not-found')
      const detail = (await retrieveDetail(organizationId, projectId, pageId))
        .data!
      expect(detail.page.publishedRevisionId).toBe(old.publishedRevisionId)
      expect(detail.approval).toMatchObject({
        awaiting: true,
        approvedBy: null,
      })
      expect(
        detail.sections.some((section) =>
          section.bodyMarkdown?.includes('ApprovalSecretBody')
        )
      ).toBe(false)
      expect(
        (await search(organizationId, projectId, 'ApprovalSecretBody')).data
          ?.items
      ).toEqual([])
      expect(
        (await getProjectDocsReadiness(tenantId, projectId)).data
      ).toMatchObject({
        approvalEnabled: true,
        counts: { 'awaiting-approval': 2 },
      })
      const check = await checkUnits(organizationId, projectId, {
        paths: [{ path: unit.sources[0]!.path, hash: unit.sources[0]!.hash }],
      })
      expect(check.error).toBeNull()
      const requirements = check.data!.requirements.filter(
        (requirement) => requirement.kind === 'endpoint'
      )
      expect(requirements.length).toBeGreaterThan(0)
      expect(
        requirements.every((requirement) => requirement.status === 'satisfied')
      ).toBe(true)
      await writeUnits(organizationId, projectId, {
        batchId: 'replace-pending',
        units: [update],
      })
      const drafts = await prisma.docsRevision.findMany({
        where: { pageId, awaitingApproval: true },
      })
      expect(drafts).toHaveLength(1)
      expect(drafts[0]).toMatchObject({ state: 'draft', runId: null })
      // Even an incorrectly Run-associated approval revision is excluded.
      const runId = generateId('run')
      await prisma.docsRevision.update({
        where: { id: drafts[0]!.id },
        data: { runId },
      })
      expect(await listDraftsForRun(tenantId, projectId, runId)).toEqual([])
      expect(
        await approvePending(
          tenantId,
          projectId,
          pageId,
          { membershipId: 'membership-person', userId: 'person' },
          now
        )
      ).toBe('approved')
      expect(
        await prisma.docsRevision.findUnique({ where: { id: drafts[0]!.id } })
      ).toMatchObject({
        state: 'published',
        awaitingApproval: false,
        publishedByMembershipId: 'membership-person',
      })
      expect(
        (
          await search(organizationId, projectId, 'ApprovalSecretBody')
        ).data?.items.some((item) => item.pageId === pageId)
      ).toBe(true)
      expect(
        await approvePending(
          tenantId,
          projectId,
          pageId,
          { membershipId: 'membership-person', userId: 'person' },
          now
        )
      ).toBe('not-pending')
    })
    it('reports an unowned config and publishes another unit in the same batch', async () => {
      const result = await writeUnits(organizationId, projectId, {
        batchId: 'partial-ownership',
        units: [
          {
            ...unit,
            kind: 'config',
            title: 'Cleanup settings',
            summary: 'Controls how long the job keeps expired records.',
            fields: { keys: [{ name: 'RETENTION_DAYS', type: 'number' }] },
            sections: [
              {
                heading: 'Keys',
                markdown: 'RETENTION_DAYS sets the retention period in days.',
              },
            ],
            unitKey: 'config:unowned/settings',
            sources: [{ path: 'unowned/settings.ts' }],
          },
          {
            ...unit,
            kind: 'job',
            title: 'Remove expired records',
            summary: 'Deletes records past their retention period.',
            fields: { trigger: 'Daily at midnight UTC' },
            sections: [
              {
                heading: 'Trigger',
                markdown:
                  'The scheduler starts cleanup after the daily backup.',
              },
            ],
            unitKey: 'job:separate/cleanup',
            sources: [{ path: 'separate/cleanup.ts' }],
          },
        ],
      })
      expect(result.error).toBeNull()
      expect(result.data?.errors).toEqual([
        {
          unitKey: 'config:unowned/settings',
          code: 'projects/docs-unit-owner-not-found',
          httpStatus: 422,
          message:
            "No Software Entity owns this page's source paths. Run the docs.init workflow for the repository, or create the owning entity with projects_write resource software_entity action update, then publish again.",
        },
      ])
      expect(result.data?.published).toEqual([
        expect.objectContaining({ unitKey: 'job:separate/cleanup' }),
      ])
      const page = await prisma.docsPage.findUniqueOrThrow({
        where: { id: result.data!.published[0]!.pageId },
        include: { entity: true },
      })
      expect(page.entity).toMatchObject({
        kind: 'worker',
        profile: 'worker-job',
      })
    })
    it('saves a profile once, publishes under a stub container, and replays without new revisions', async () => {
      const profile = {
        classifiedAt: '2026-10-24T00:00:00Z',
        detectorVersion: '2',
        containers: [
          {
            path: 'apps/api',
            name: 'api',
            type: 'service-api' as const,
            prototype: false,
            signals: ['hono'],
          },
        ],
      }
      expect(
        (await checkUnits(organizationId, projectId, { paths: [], profile }))
          .data
      ).toMatchObject({ profile, repoWrites: false })
      expect(
        (
          await checkUnits(organizationId, projectId, {
            paths: [],
            profile: { ...profile, detectorVersion: '3' },
          })
        ).data?.profile
      ).toEqual(profile)
      const body: DocsWriteUnitsInput = {
        batchId: 'units-first',
        units: [unit],
      }
      const first = await writeUnits(organizationId, projectId, body)
      expect(first.error).toBeNull()
      expect(first.data).toMatchObject({
        replayed: false,
        published: [{ unitKey: unit.unitKey, status: 'published' }],
      })
      const page = await prisma.docsPage.findUniqueOrThrow({
        where: { id: first.data!.published[0]!.pageId },
        include: { parent: true, sections: true, revisions: true },
      })
      expect(page.parent).toMatchObject({
        unitKind: 'module',
        unitStatus: 'stub',
        unitKey: 'module:apps/api/index',
      })
      expect(page.sections[0]?.provenance).toMatchObject({
        origin: 'code-derived',
        trust: 'client-observed',
        sources: [
          { path: unit.sources[0]!.path, revision: unit.sources[0]!.hash },
        ],
      })
      expect(page.revisions[0]?.publicationBoundary).toBe(
        'workspace-observation'
      )
      const replay = await writeUnits(organizationId, projectId, body)
      expect(replay.data).toEqual({ ...first.data, replayed: true })
      expect(await prisma.docsRevision.count({ where: { projectId } })).toBe(1)
      const check = await checkUnits(organizationId, projectId, {
        paths: [
          { path: unit.sources[0]!.path, hash: 'different' },
          { path: 'apps/api/components/Button.tsx' },
        ],
      })
      expect(check.data?.covered[0]?.units[0]?.stale).toBe(true)
      // Templates follow open requirements: the stale endpoint page reopens
      // its requirement, the new component is missing, and the container
      // has no overview yet.
      expect(Object.keys(check.data!.templates).sort()).toEqual([
        'component',
        'endpoint',
        'overview',
      ])
      expect(JSON.stringify(check.data)).not.toMatch(
        /bodyMarkdown|Returns the users/
      )
    })
    it.each([
      { markdown: '- [ ] Implement this later', httpStatus: 400 },
      { markdown: '{% callout type="tip" %}unclosed tag', httpStatus: 422 },
    ])(
      'publishes only the valid page when the other page fails with $httpStatus',
      async ({ markdown, httpStatus }) => {
        const result = await writeUnits(organizationId, projectId, {
          batchId: 'invalid',
          units: [
            endpoint,
            {
              ...unit,
              unitKey: 'module:apps/api/invalid',
              kind: 'module',
              sections: [{ heading: 'Overview', markdown }],
            },
          ],
        })
        expect(result.error).toBeNull()
        expect(result.data?.errors).toEqual([
          expect.objectContaining({
            unitKey: 'module:apps/api/invalid',
            httpStatus,
          }),
        ])
        expect(result.data?.published).toEqual([
          expect.objectContaining({ unitKey: endpoint.unitKey }),
        ])
        expect(
          await prisma.docsPage.count({
            where: { projectId, unitKey: 'module:apps/api/invalid' },
          })
        ).toBe(0)
      }
    )
    // Regression: PROJ-1137, a rejected batch reserved its ID.
    it('allows a corrected retry when every unit failed validation', async () => {
      const batchId = 'retry-validation'
      const failed = await writeUnits(organizationId, projectId, {
        batchId,
        units: [
          {
            ...unit,
            sections: [
              { heading: 'Request', markdown: '- [ ] Implement this later' },
            ],
          },
        ],
      })
      expect(failed.data?.errors).toHaveLength(1)
      expect(failed.data?.published).toHaveLength(0)
      const retry = await writeUnits(organizationId, projectId, {
        batchId,
        units: [unit],
      })
      expect(retry.error).toBeNull()
      expect(retry.data?.published).toHaveLength(1)
    })
    it('preserves inferred section provenance and rejects changed payloads with a reused batch id', async () => {
      const body: DocsWriteUnitsInput = {
        batchId: 'inferred',
        units: [{ ...unit, confidence: 'inferred' }],
      }
      const first = await writeUnits(organizationId, projectId, body)
      expect(first.error).toBeNull()
      const section = await prisma.docsSection.findFirstOrThrow({
        where: { projectId },
      })
      expect(section.provenance).toMatchObject({ origin: 'agent-inferred' })
      const conflict = await writeUnits(organizationId, projectId, {
        ...body,
        units: [{ ...unit, title: 'Different' }],
      })
      expect(conflict.error).not.toBeNull()
      expect(await prisma.docsRevision.count({ where: { projectId } })).toBe(1)
    })
    it('returns project config without 400 after docs.write on a fresh project (D2)', async () => {
      const written = await writeUnits(organizationId, projectId, {
        batchId: 'fresh-project-config',
        units: [unit],
      })
      expect(written.error).toBeNull()
      expect(written.data?.published).toHaveLength(1)

      const config = await getProjectConfig(organizationId, projectId)
      expect(config.error).toBeNull()
      expect(config.data).toMatchObject({
        object: 'projects.docs-project-config',
      })
    })
    it('records refusal activityEvent for an agent execution without violating actor_type check (PROJ-183)', async () => {
      const workflowStateId = generateId('workflowState')
      const issueId = generateId('issue')
      const runId = generateId('run')
      const executionId = generateId('execution')
      await prisma.workflowState.create({
        data: {
          id: workflowStateId,
          tenantId,
          key: 'todo',
          name: 'Todo',
          category: 'unstarted',
          color: '#000',
          createdAt: now,
          updatedAt: now,
        },
      })
      await prisma.issue.create({
        data: {
          id: issueId,
          tenantId,
          projectId,
          number: 183,
          identifier: 'UNIT-183',
          title: 'Docs write agent author',
          status: 'todo',
          workflowStateId,
          priority: 'none',
          typeKey: 'task',
          position: 0,
          createdAt: now,
          updatedAt: now,
        },
      })
      await prisma.run.create({
        data: {
          id: runId,
          tenantId,
          projectId,
          issueId,
          number: 1,
          title: 'Docs write run',
          status: 'implementing',
          targets: [],
          createdAt: now,
          updatedAt: now,
        },
      })
      await prisma.execution.create({
        data: {
          id: executionId,
          tenantId,
          runId,
          role: 'implementer',
          status: 'running',
          createdAt: now,
          updatedAt: now,
        },
      })

      const invalidUnit = {
        ...unit,
        unitKey: 'endpoint:apps/api/bad-markdoc',
        sections: [
          {
            heading: 'Overview',
            markdown: '{% callout type="tip" %}unclosed tag',
          },
        ],
      }
      const result = await writeUnits(organizationId, projectId, {
        batchId: 'agent-refusal-activity',
        executionId,
        units: [unit, invalidUnit],
      })
      expect(result.error).toBeNull()
      expect(result.data?.published).toHaveLength(1)
      expect(result.data?.errors).toHaveLength(1)
      expect(result.data?.errors[0]?.code).toBe('docs/invalid-markdoc')

      const events = await prisma.activityEvent.findMany({
        where: { tenantId, entityType: 'execution', entityId: executionId },
      })
      expect(events).toHaveLength(1)
      expect(events[0]).toMatchObject({
        actorType: 'agent',
        actorId: executionId,
        entityType: 'execution',
        entityId: executionId,
        eventType: 'docs.unit-refused',
      })
    })
  }
)
