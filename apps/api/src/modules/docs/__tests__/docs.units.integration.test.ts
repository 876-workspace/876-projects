import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { prisma, disconnectDb } from '../../../db/index.js'
import { generateId } from '../../../platform/ids.js'
import { checkUnits, writeUnits } from '../docs.units.js'
import type { DocsWriteUnitsInput } from '@876/projects/contracts'

describe.runIf(process.env.PROJECTS_DOCS_DB_TESTS === '1')(
  'documentation units persistence',
  () => {
    let tenantId: string, projectId: string, organizationId: string
    const now = BigInt(Math.floor(Date.now() / 1000))
    beforeEach(async () => {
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
    it('reports an unowned config and publishes another unit in the same batch', async () => {
      const result = await writeUnits(organizationId, projectId, {
        batchId: 'partial-ownership',
        units: [
          {
            ...unit,
            kind: 'config',
            unitKey: 'config:unowned/settings',
            sources: [{ path: 'unowned/settings.ts' }],
          },
          {
            ...unit,
            kind: 'job',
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
            "No Software Entity owns this page's source paths. Run docs_init for the repository, or create the owning entity with software_entity_upsert, then publish again.",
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
    it('rolls the entire batch back when one unit fails content validation', async () => {
      const result = await writeUnits(organizationId, projectId, {
        batchId: 'invalid',
        units: [
          unit,
          {
            ...unit,
            unitKey: 'module:apps/api/invalid',
            kind: 'module',
            sections: [
              { heading: 'Todo', markdown: '- [ ] Implement this later' },
            ],
          },
        ],
      })
      expect(result.error).not.toBeNull()
      expect(await prisma.docsPage.count({ where: { projectId } })).toBe(0)
      expect(
        await prisma.docsPublicationBatch.count({ where: { projectId } })
      ).toBe(0)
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
  }
)
