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
import { readCatalog, retrieveDetail, search } from '../docs.reads.js'
import { listReaderPages } from '../docs.reads.repository.js'
import { getProjectConfig } from '../docs.project-config.js'
import { backfillMissingProjectConfigs } from '../docs.project-config.repository.js'
import { approvePending } from '../docs.approval.repository.js'
import { getProjectDocsReadiness } from '../../projects/project-docs.service.js'
import { getProjectProgress } from '../../projects/project-progress.service.js'
import * as projectsRepository from '../../projects/projects.repository.js'
import { listDraftsForRun } from '../docs.merge.repository.js'

describe.runIf(process.env.PROJECTS_DOCS_DB_TESTS === '1')(
  'documentation units persistence',
  () => {
    let tenantId: string, projectId: string, organizationId: string
    const now = BigInt(Math.floor(Date.now() / 1000))
    beforeEach(async () => {
      vi.spyOn(preferences, 'resolveForProject').mockResolvedValue([])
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
      fields: {
        method: 'GET',
        path: '/users',
        auth: 'Session or API key',
        permissions: ['projects.view'],
        dataScope: 'Caller organization',
        params: [],
        requestBody: 'No request body.',
        responses: { '200': 'List of users.' },
        errors: ['auth/unauthenticated'],
        sideEffects: [],
      },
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
    it('keeps readers and search on published content until approval, replacing pending revisions', async () => {
      const first = await writeUnits(organizationId, projectId, {
        batchId: 'published-first',
        units: [unit],
      })
      const pageId = first.data!.published[0]!.pageId
      const old = await prisma.docsPage.findUniqueOrThrow({
        where: { id: pageId },
      })
      vi.mocked(preferences.resolveForProject).mockResolvedValue([
        {
          key: 'docs.approval',
          value: 'on',
          source: 'project',
          sourceScopeId: projectId,
          lockedBy: null,
          revision: 1,
          enforced: true,
        },
      ])
      const update = {
        ...unit,
        sections: [
          {
            heading: 'Request',
            markdown: 'ApprovalSecretBody describes the updated interface.',
          },
        ],
      }
      const pending = await writeUnits(organizationId, projectId, {
        batchId: 'pending',
        units: [update, { ...unit, unitKey: 'endpoint:apps/api/teams' }],
      })
      expect(
        pending.data?.published.every(
          (entry) => entry.status === 'awaiting-approval'
        )
      ).toBe(true)
      const newPageId = pending.data!.published[1]!.pageId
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
            unitKey: 'config:unowned/settings',
            fields: {},
            sections: [
              { heading: 'Keys', markdown: 'Settings for the unowned config.' },
            ],
            sources: [{ path: 'unowned/settings.ts' }],
          },
          {
            ...unit,
            kind: 'job',
            unitKey: 'job:separate/cleanup',
            fields: {},
            sections: [
              { heading: 'Trigger', markdown: 'Runs nightly to clean up expired rows.' },
            ],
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
        published: [{ unitKey: unit.unitKey, status: 'draft' }],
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
    it('refuses a unit that fails documentation checks with findings while storing valid sibling units', async () => {
      const result = await writeUnits(organizationId, projectId, {
        batchId: 'invalid',
        units: [
          unit,
          {
            ...unit,
            unitKey: 'module:apps/api/invalid',
            kind: 'module',
            fields: {},
            sections: [
              { heading: 'Purpose', markdown: '- [ ] Implement this later' },
            ],
          },
        ],
      })
      expect(result.error).toBeNull()
      expect(result.data?.published.map((entry) => entry.unitKey)).toEqual([
        unit.unitKey,
      ])
      expect(result.data?.errors).toEqual([
        expect.objectContaining({
          unitKey: 'module:apps/api/invalid',
          code: 'projects/invalid-request',
          httpStatus: 400,
          findings: expect.arrayContaining([
            expect.objectContaining({
              ruleId: 'DW-01',
              severity: 'error',
            }),
          ]),
        }),
      ])
      expect(
        await prisma.docsPage.findFirst({
          where: { projectId, unitKey: 'module:apps/api/invalid' },
        })
      ).toBeNull()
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
    it('records a docs.write refusal with an allowed Postgres actor_type, returns findings, escalates on second refusal, and isolates tenants', async () => {
      const workflowStateId = generateId('workflowState')
      const issueId = generateId('issue')
      const runId = generateId('run')
      const executionId = generateId('execution')
      await prisma.workflowState.create({
        data: {
          id: workflowStateId,
          tenantId,
          key: 'todo',
          name: 'To do',
          category: 'unstarted',
          color: '#6b7280',
          createdAt: now,
          updatedAt: now,
        },
      })
      await prisma.issue.create({
        data: {
          id: issueId,
          tenantId,
          projectId,
          workflowStateId,
          number: 1,
          identifier: 'UNIT-1',
          title: 'Test refusal recording',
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
          title: 'Test refusal run',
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
          role: 'documenter',
          status: 'running',
          createdAt: now,
          updatedAt: now,
        },
      })
      const refusedUnit = {
        ...unit,
        unitKey: 'module:apps/api/bad-title',
        kind: 'module' as const,
        title: 'apps/api/src/routes/users.ts',
      }
      const first = await writeUnits(organizationId, projectId, {
        batchId: 'refusal-first',
        executionId,
        units: [refusedUnit],
      })
      expect(first.error).toBeNull()
      expect(first.data?.published).toEqual([])
      expect(first.data?.errors).toHaveLength(1)
      expect(first.data?.errors[0]).toMatchObject({
        unitKey: refusedUnit.unitKey,
        code: 'projects/invalid-request',
        httpStatus: 400,
      })
      expect(first.data?.errors[0]?.findings).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            ruleId: 'DW-06e',
            severity: 'error',
            section: 'title',
          }),
        ])
      )
      expect(first.data?.errors[0]?.escalation).toBeUndefined()

      const second = await writeUnits(organizationId, projectId, {
        batchId: 'refusal-second',
        executionId,
        units: [refusedUnit],
      })
      expect(second.error).toBeNull()
      expect(second.data?.errors[0]?.escalation).toContain('failed the documentation checks twice')

      const events = await prisma.activityEvent.findMany({
        where: { tenantId, entityType: 'execution', entityId: executionId },
        orderBy: { createdAt: 'asc' },
      })
      expect(events.map((e) => e.eventType)).toEqual([
        'docs.unit-refused',
        'docs.unit-refused',
        'docs.unit-escalated',
      ])
      expect(events.every((e) => e.actorType === 'agent' && e.actorId === executionId)).toBe(true)

      // Second organization cannot see or record refusals against this execution.
      const otherTenantId = generateId('tenant')
      const otherOrgId = `other-${randomUUID()}`
      const otherProjectId = generateId('project')
      await prisma.tenant.create({
        data: { id: otherTenantId, organizationId: otherOrgId, createdAt: now, updatedAt: now },
      })
      await prisma.project.create({
        data: {
          id: otherProjectId,
          tenantId: otherTenantId,
          key: 'OTH',
          slug: otherOrgId,
          name: 'Other',
          createdAt: now,
          updatedAt: now,
        },
      })
      try {
        const crossTenant = await writeUnits(otherOrgId, otherProjectId, {
          batchId: 'cross-tenant-refusal',
          executionId,
          units: [refusedUnit],
        })
        expect(crossTenant.error).toBeNull()
        expect(crossTenant.data?.errors[0]?.escalation).toBeUndefined()
        expect(
          await prisma.activityEvent.count({ where: { tenantId: otherTenantId } })
        ).toBe(0)
        expect(
          await prisma.activityEvent.count({
            where: { tenantId, entityId: executionId },
          })
        ).toBe(3)
      } finally {
        await prisma.tenant.delete({ where: { id: otherTenantId } })
      }
    })
    it('makes a docs.write page on a proposed stub entity immediately readable without manual depth or reviewState changes', async () => {
      const entityId = generateId('softwareEntity')
      const repoId = generateId('repository')
      const bindingId = generateId('softwareBinding')
      await prisma.repository.create({
        data: {
          id: repoId,
          tenantId,
          name: 'app-repo',
          createdAt: now,
          updatedAt: now,
        },
      })
      await prisma.softwareEntity.create({
        data: {
          id: entityId,
          tenantId,
          projectId,
          key: 'users-api',
          name: 'Users API',
          kind: 'application',
          profile: 'http-api',
          docDepth: 'stub',
          reviewState: 'proposed',
          createdAt: now,
          updatedAt: now,
        },
      })
      await prisma.softwareBinding.create({
        data: {
          id: bindingId,
          tenantId,
          repositoryId: repoId,
          kind: 'path',
          locator: 'apps/api/routes',
          identityKey: `path:${repoId}:apps/api/routes`,
          createdAt: now,
        },
      })
      await prisma.softwareBindingLink.create({
        data: {
          id: generateId('softwareBindingLink'),
          tenantId,
          projectId,
          bindingId,
          ownerType: 'software-entity',
          ownerId: entityId,
          role: 'implementation',
          createdAt: now,
          updatedAt: now,
        },
      })

      const written = await writeUnits(organizationId, projectId, {
        batchId: 'proposed-entity-publish',
        units: [unit],
      })
      expect(written.error).toBeNull()
      const pageId = written.data!.published[0]!.pageId

      const updatedEntity = await prisma.softwareEntity.findUniqueOrThrow({
        where: { id: entityId },
      })
      expect(updatedEntity.docDepth).toBe('documented')
      expect(updatedEntity.reviewState).toBe('proposed')

      const navPages = await listReaderPages(tenantId, projectId)
      expect(navPages.some((p) => p.id === pageId)).toBe(true)

      const detail = await retrieveDetail(organizationId, projectId, pageId)
      expect(detail.error).toBeNull()
      expect(detail.data?.page.id).toBe(pageId)

      const catalog = await readCatalog(organizationId, projectId)
      expect(catalog.error).toBeNull()
      expect(
        catalog.data?.products.some(
          (product) => product.entityId === entityId && product.sets.length > 0
        )
      ).toBe(true)

      const found = await search(organizationId, projectId, 'visible to the caller')
      expect(found.error).toBeNull()
      expect(found.data?.items.some((item) => item.pageId === pageId)).toBe(true)

      // Approving a pending docs.write page on a proposed stub entity also raises docDepth and makes it readable.
      const approvalEntityId = generateId('softwareEntity')
      const approvalBindingId = generateId('softwareBinding')
      await prisma.softwareEntity.create({
        data: {
          id: approvalEntityId,
          tenantId,
          projectId,
          key: 'teams-api',
          name: 'Teams API',
          kind: 'application',
          profile: 'http-api',
          docDepth: 'stub',
          reviewState: 'proposed',
          createdAt: now,
          updatedAt: now,
        },
      })
      await prisma.softwareBinding.create({
        data: {
          id: approvalBindingId,
          tenantId,
          repositoryId: repoId,
          kind: 'path',
          locator: 'apps/api/teams',
          identityKey: `path:${repoId}:apps/api/teams`,
          createdAt: now,
        },
      })
      await prisma.softwareBindingLink.create({
        data: {
          id: generateId('softwareBindingLink'),
          tenantId,
          projectId,
          bindingId: approvalBindingId,
          ownerType: 'software-entity',
          ownerId: approvalEntityId,
          role: 'implementation',
          createdAt: now,
          updatedAt: now,
        },
      })
      vi.mocked(preferences.resolveForProject).mockResolvedValue([
        {
          key: 'docs.approval',
          value: 'on',
          source: 'project',
          sourceScopeId: projectId,
          lockedBy: null,
          revision: 1,
          enforced: true,
        },
      ])
      const pendingWrite = await writeUnits(organizationId, projectId, {
        batchId: 'proposed-entity-approval',
        units: [
          {
            ...unit,
            unitKey: 'endpoint:apps/api/teams',
            title: 'List teams',
            sources: [{ path: 'apps/api/teams/routes.ts', hash: 'abcdef1234567890' }],
          },
        ],
      })
      expect(pendingWrite.error).toBeNull()
      const approvedPageId = pendingWrite.data!.published[0]!.pageId
      expect(
        await approvePending(
          tenantId,
          projectId,
          approvedPageId,
          { membershipId: 'mem_1', userId: 'usr_1' },
          now
        )
      ).toBe('approved')
      expect(
        (await prisma.softwareEntity.findUniqueOrThrow({ where: { id: approvalEntityId } }))
          .docDepth
      ).toBe('documented')
      expect(
        (await retrieveDetail(organizationId, projectId, approvedPageId)).error
      ).toBeNull()

      // Second organization cannot read the published page.
      const otherTenantId = generateId('tenant')
      const otherOrgId = `other-${randomUUID()}`
      await prisma.tenant.create({
        data: { id: otherTenantId, organizationId: otherOrgId, createdAt: now, updatedAt: now },
      })
      try {
        expect(
          (await retrieveDetail(otherOrgId, projectId, pageId)).error
        ).not.toBeNull()
        expect(await listReaderPages(otherTenantId, projectId)).toEqual([])
      } finally {
        await prisma.tenant.delete({ where: { id: otherTenantId } })
      }
    })
    it('creates docs config on project creation and idempotently backfills existing projects without overwriting configs or pages', async () => {
      const createdProject = await projectsRepository.create({
        id: generateId('project'),
        tenantId,
        name: 'Auto Configured',
        key: 'AUTO',
        slug: `auto-${randomUUID()}`,
        status: 'planned',
        health: 'on-track',
        nextIssueNumber: 1,
        position: 1,
        createdAt: now,
        updatedAt: now,
      })
      expect(createdProject).not.toBeNull()
      const autoConfig = await prisma.docsProjectConfig.findUnique({
        where: { projectId: createdProject!.id },
      })
      expect(autoConfig).toMatchObject({
        tenantId,
        projectId: createdProject!.id,
        archetypes: [],
        categoryGroups: [],
        repoWrites: false,
      })

      // Existing project (created directly without config) plus an existing configured project with a page.
      const configuredProjectId = generateId('project')
      await prisma.project.create({
        data: {
          id: configuredProjectId,
          tenantId,
          key: 'CONF',
          slug: `conf-${randomUUID()}`,
          name: 'Configured',
          createdAt: now,
          updatedAt: now,
        },
      })
      await prisma.docsProjectConfig.create({
        data: {
          id: generateId('docsProjectConfig'),
          tenantId,
          projectId: configuredProjectId,
          archetypes: ['sdk'],
          categoryGroups: ['Install', 'Quickstart'],
          repoWrites: true,
          updatedAt: 1700000000n,
        },
      })
      const existingPageId = generateId('docsPage')
      await prisma.docsPage.create({
        data: {
          id: existingPageId,
          tenantId,
          projectId: configuredProjectId,
          key: 'existing-page',
          title: 'Existing page',
          mode: 'explanation',
          audience: 'developer',
          createdAt: now,
          updatedAt: now,
        },
      })

      // Second tenant with a missing-config project must not be touched by tenant-scoped backfill.
      const otherTenantId = generateId('tenant')
      const otherProjectId = generateId('project')
      await prisma.tenant.create({
        data: {
          id: otherTenantId,
          organizationId: `other-${randomUUID()}`,
          createdAt: now,
          updatedAt: now,
        },
      })
      await prisma.project.create({
        data: {
          id: otherProjectId,
          tenantId: otherTenantId,
          key: 'OTH2',
          slug: `oth2-${randomUUID()}`,
          name: 'Other Legacy',
          createdAt: now,
          updatedAt: now,
        },
      })

      try {
        const dryRun = await backfillMissingProjectConfigs({
          tenantId,
          apply: false,
          now,
        })
        expect(dryRun).toEqual({
          projectsScanned: 3,
          missing: 1,
          created: 0,
          existing: 2,
        })
        expect(
          await prisma.docsProjectConfig.findUnique({ where: { projectId } })
        ).toBeNull()

        const applied = await backfillMissingProjectConfigs({
          tenantId,
          apply: true,
          now,
        })
        expect(applied).toEqual({
          projectsScanned: 3,
          missing: 1,
          created: 1,
          existing: 2,
        })
        expect(
          await prisma.docsProjectConfig.findUnique({ where: { projectId } })
        ).toMatchObject({
          tenantId,
          projectId,
          archetypes: [],
          categoryGroups: [],
          repoWrites: false,
        })

        // Re-running is idempotent and leaves existing config and pages untouched.
        const secondRun = await backfillMissingProjectConfigs({
          tenantId,
          apply: true,
          now: now + 100n,
        })
        expect(secondRun).toEqual({
          projectsScanned: 3,
          missing: 0,
          created: 0,
          existing: 3,
        })
        expect(
          await prisma.docsProjectConfig.findUnique({
            where: { projectId: configuredProjectId },
          })
        ).toMatchObject({
          archetypes: ['sdk'],
          categoryGroups: ['Install', 'Quickstart'],
          repoWrites: true,
          updatedAt: 1700000000n,
        })
        expect(
          await prisma.docsPage.findUnique({ where: { id: existingPageId } })
        ).toMatchObject({ title: 'Existing page' })
        expect(
          await prisma.docsProjectConfig.findUnique({
            where: { projectId: otherProjectId },
          })
        ).toBeNull()
      } finally {
        await prisma.tenant.delete({ where: { id: otherTenantId } })
      }
    })
  }
)
