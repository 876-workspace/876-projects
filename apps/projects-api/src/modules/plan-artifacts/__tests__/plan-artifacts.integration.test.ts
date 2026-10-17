import { createHash } from 'node:crypto'
import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { prisma, disconnectDb } from '../../../db/index.js'
import { generateId } from '../../../platform/ids.js'
import type { ServiceResult } from '../../../http/result.js'
import * as artifacts from '../plan-artifacts.service.js'
import * as plans from '../../docs/docs.plans.service.js'

function data<T>(result: ServiceResult<T>): T {
  if (result.error) throw new Error(JSON.stringify(result.error))
  return result.data
}

function storageStub(sources: Record<string, Buffer>) {
  return {
    openUpload: async () => ({
      data: {
        sessionId: 'upl_1',
        fileId: 'file_1',
        uploadUrl: 'https://r2.example/upload',
        method: 'PUT',
        headers: {},
        expiresAt: 1787767500,
      },
      error: null as null,
    }),
    completeUpload: async (sessionId: string) => ({
      data: {
        id: `file_${sessionId}`,
        ownerId: 'OWNER',
        ownerType: 'organization',
        sourceAppId: '876-projects',
        purpose: 'projects_plan_artifact',
        category: 'attachment',
        audience: 'app',
        status: 'ready',
        contentType: 'text/html',
        sizeBytes: sources[sessionId]?.byteLength ?? 0,
      },
      error: null as null,
    }),
    createReadUrl: async (fileId: string) => ({
      data: { url: `https://r2.example/${fileId}` },
      error: null as null,
    }),
    fetchBytes: async (url: string) => {
      const fileId = url.split('/').pop() ?? ''
      const sessionId = fileId.replace(/^file_/, '')
      const bytes = sources[sessionId]
      if (!bytes) throw new Error(`No bytes for ${url}`)
      return bytes
    },
    deleteFile: async () => ({ data: null, error: null }) as const,
  }
}

describe.runIf(process.env.PROJECTS_PLANS_DB_TESTS === '1')(
  'plan artifact persistence',
  () => {
    let tenantId: string
    let organizationId: string
    let projectId: string
    const stamp = 1787767200n

    beforeEach(async () => {
      const suffix = randomUUID()
      tenantId = generateId('tenant')
      organizationId = `artifact-org-${suffix}`
      projectId = generateId('project')
      await prisma.tenant.create({
        data: {
          id: tenantId,
          organizationId,
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await prisma.project.create({
        data: {
          id: projectId,
          tenantId,
          key: 'ART',
          slug: suffix,
          name: 'Artifacts',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
    })

    afterEach(async () => {
      await prisma.tenant.delete({ where: { id: tenantId } })
    })
    afterAll(disconnectDb)

    it('publishes immutable versions with dense numbering and hashes', async () => {
      const sources = {
        upl_one: Buffer.from('<p>one</p>'),
        upl_two: Buffer.from('<p>two</p>'),
      }
      const storage = storageStub(sources)
      const withOwner = {
        ...storage,
        completeUpload: async (sessionId: string) => ({
          data: {
            id: `file_${sessionId}`,
            ownerId: organizationId,
            ownerType: 'organization',
            sourceAppId: '876-projects',
            purpose: 'projects_plan_artifact',
            category: 'attachment',
            audience: 'app',
            status: 'ready',
            contentType: 'text/html',
            sizeBytes:
              sources[sessionId as keyof typeof sources]?.byteLength ?? 0,
          },
          error: null as null,
        }),
      }
      const created = data(
        await artifacts.create(organizationId, projectId, {
          title: 'Viz',
          authorUserId: 'usr_human',
        })
      )
      expect(created.currentVersion).toBe(0)

      const v1 = data(
        await artifacts.createVersion(
          organizationId,
          projectId,
          created.id,
          {
            uploadSessionId: 'upl_one',
            fallbackText: 'Fallback one',
            searchableSummary: 'Summary one',
            authorUserId: 'usr_human',
          },
          withOwner as never
        )
      )
      expect(v1.version).toBe(1)
      expect(v1.contentHash).toBe(
        createHash('sha256').update(sources.upl_one).digest('hex')
      )

      const v2 = data(
        await artifacts.createVersion(
          organizationId,
          projectId,
          created.id,
          {
            uploadSessionId: 'upl_two',
            fallbackText: 'Fallback two',
            searchableSummary: 'Summary two',
            expectedVersion: 1,
            authorUserId: 'usr_human',
          },
          withOwner as never
        )
      )
      expect(v2.version).toBe(2)

      const retrieved = data(
        await artifacts.retrieve(organizationId, projectId, created.id)
      )
      expect(retrieved.artifact.currentVersion).toBe(2)
      expect(retrieved.versions).toHaveLength(2)

      const pinned = data(
        await artifacts.resolve(organizationId, projectId, created.id, 1)
      )
      expect(pinned.available).toBe(true)
      expect(pinned.contentHash).toBe(v1.contentHash)
      expect(pinned.fallbackText).toBe('Fallback one')

      const content = data(
        await artifacts.readContent(
          organizationId,
          projectId,
          created.id,
          1,
          'usr_human',
          withOwner as never
        )
      )
      expect(content.bytes.toString()).toBe('<p>one</p>')
      expect(content.contentSecurityPolicy).toContain("connect-src 'none'")
    })

    it('rejects stale version appends without claiming a number', async () => {
      const sources = { upl_a: Buffer.from('<p>a</p>') }
      const storage = storageStub(sources)
      const withOwner = {
        ...storage,
        completeUpload: async (sessionId: string) => ({
          data: {
            id: `file_${sessionId}`,
            ownerId: organizationId,
            ownerType: 'organization',
            sourceAppId: '876-projects',
            purpose: 'projects_plan_artifact',
            category: 'attachment',
            audience: 'app',
            status: 'ready',
            contentType: 'text/html',
            sizeBytes:
              sources[sessionId as keyof typeof sources]?.byteLength ?? 0,
          },
          error: null as null,
        }),
      }
      const created = data(
        await artifacts.create(organizationId, projectId, { title: 'Viz' })
      )
      const stale = await artifacts.createVersion(
        organizationId,
        projectId,
        created.id,
        {
          uploadSessionId: 'upl_a',
          fallbackText: 'Fallback',
          searchableSummary: 'Summary',
          expectedVersion: 4,
        },
        withOwner as never
      )
      expect(stale.error?.code).toBe('projects/artifact-stale-version')
      expect(stale.error?.details).toEqual({
        expectedVersion: 4,
        currentVersion: 0,
      })
      const retrieved = data(
        await artifacts.retrieve(organizationId, projectId, created.id)
      )
      expect(retrieved.versions).toHaveLength(0)
    })

    it('rejects stale artifact attaches on plan writes without storing a revision', async () => {
      const sources = { upl_pin: Buffer.from('<p>pin</p>') }
      const storage = storageStub(sources)
      const withOwner = {
        ...storage,
        completeUpload: async (sessionId: string) => ({
          data: {
            id: `file_${sessionId}`,
            ownerId: organizationId,
            ownerType: 'organization',
            sourceAppId: '876-projects',
            purpose: 'projects_plan_artifact',
            category: 'attachment',
            audience: 'app',
            status: 'ready',
            contentType: 'text/html',
            sizeBytes:
              sources[sessionId as keyof typeof sources]?.byteLength ?? 0,
          },
          error: null as null,
        }),
      }
      const created = data(
        await artifacts.create(organizationId, projectId, { title: 'Viz' })
      )
      data(
        await artifacts.createVersion(
          organizationId,
          projectId,
          created.id,
          {
            uploadSessionId: 'upl_pin',
            fallbackText: 'Fallback',
            searchableSummary: 'Summary',
          },
          withOwner as never
        )
      )
      const pinDoc = (artifactId: string, artifactVersion: number) => ({
        schema: '876.richdoc',
        version: 1,
        blocks: [
          {
            id: 'blk_stale1',
            type: 'interactive-html',
            data: {
              artifactId,
              artifactVersion,
              title: 'Viz',
              description: 'Stale pin',
            },
          },
        ],
      })
      const missingVersion = await plans.create(organizationId, projectId, {
        title: 'Stale version plan',
        kind: 'exploration',
        contentFormat: 'richdoc',
        content: pinDoc(created.id, 7),
        authorUserId: 'usr_human',
      })
      expect(missingVersion.error?.code).toBe(
        'projects/artifact-version-not-found'
      )
      const unknownArtifact = await plans.create(organizationId, projectId, {
        title: 'Unknown artifact plan',
        kind: 'exploration',
        contentFormat: 'richdoc',
        content: pinDoc('art_doesnotexist', 1),
        authorUserId: 'usr_human',
      })
      expect(unknownArtifact.error?.code).toBe('projects/artifact-not-found')

      const otherProjectId = generateId('project')
      await prisma.project.create({
        data: {
          id: otherProjectId,
          tenantId,
          key: 'ART2',
          slug: `other-${randomUUID()}`,
          name: 'Other',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      const foreign = data(
        await artifacts.create(organizationId, otherProjectId, {
          title: 'Away',
        })
      )
      const crossProject = await plans.create(organizationId, projectId, {
        title: 'Cross project plan',
        kind: 'exploration',
        contentFormat: 'richdoc',
        content: pinDoc(foreign.id, 1),
        authorUserId: 'usr_human',
      })
      expect(crossProject.error?.code).toBe('projects/artifact-not-found')

      const plan = data(
        await plans.create(organizationId, projectId, {
          title: 'Pinned plan',
          kind: 'exploration',
          body: 'Markdown body',
          authorUserId: 'usr_human',
        })
      )
      const staleUpdate = await plans.update(
        organizationId,
        projectId,
        plan.id,
        {
          contentFormat: 'richdoc',
          content: pinDoc(created.id, 7),
          expectedRevisionId: plan.page.currentRevisionId ?? '',
          authorUserId: 'usr_human',
        }
      )
      expect(staleUpdate.error?.code).toBe(
        'projects/artifact-version-not-found'
      )
      const unchanged = data(
        await plans.retrieve(organizationId, projectId, plan.id)
      )
      expect(unchanged.page.currentRevisionId).toBe(plan.page.currentRevisionId)

      data(await artifacts.revoke(organizationId, projectId, created.id))
      const revokedAttach = data(
        await plans.create(organizationId, projectId, {
          title: 'Revoked pin plan',
          kind: 'exploration',
          contentFormat: 'richdoc',
          content: pinDoc(created.id, 1),
          authorUserId: 'usr_human',
        })
      )
      expect(revokedAttach.page.currentRevisionId).toBeTruthy()
    })

    it('keeps revoked pins addressable with fallback but serves no bytes', async () => {
      const sources = { upl_r: Buffer.from('<p>r</p>') }
      const storage = storageStub(sources)
      const withOwner = {
        ...storage,
        completeUpload: async (sessionId: string) => ({
          data: {
            id: `file_${sessionId}`,
            ownerId: organizationId,
            ownerType: 'organization',
            sourceAppId: '876-projects',
            purpose: 'projects_plan_artifact',
            category: 'attachment',
            audience: 'app',
            status: 'ready',
            contentType: 'text/html',
            sizeBytes:
              sources[sessionId as keyof typeof sources]?.byteLength ?? 0,
          },
          error: null as null,
        }),
      }
      const created = data(
        await artifacts.create(organizationId, projectId, { title: 'Viz' })
      )
      data(
        await artifacts.createVersion(
          organizationId,
          projectId,
          created.id,
          {
            uploadSessionId: 'upl_r',
            fallbackText: 'Surviving fallback',
            searchableSummary: 'Summary',
          },
          withOwner as never
        )
      )
      const revoked = data(
        await artifacts.revoke(organizationId, projectId, created.id)
      )
      expect(revoked.status).toBe('revoked')

      const pinned = data(
        await artifacts.resolve(organizationId, projectId, created.id, 1)
      )
      expect(pinned.available).toBe(false)
      expect(pinned.fallbackText).toBe('Surviving fallback')

      const content = await artifacts.readContent(
        organizationId,
        projectId,
        created.id,
        1,
        'usr_human',
        withOwner as never
      )
      expect(content.error?.code).toBe('projects/artifact-revoked')
    })

    it('keeps plan revisions and run pins on the original version after republish', async () => {
      const issueId = generateId('issue')
      await prisma.issue.create({
        data: {
          id: issueId,
          tenantId,
          projectId,
          number: 1,
          identifier: 'ART-1',
          title: 'Flow issue',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      const authorRun = await prisma.run.create({
        data: {
          id: generateId('run'),
          tenantId,
          issueId,
          projectId,
          number: 1,
          title: 'Flow run',
          targets: [],
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      const author = await prisma.execution.create({
        data: {
          id: generateId('execution'),
          tenantId,
          runId: authorRun.id,
          role: 'implementer',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      const sources = {
        upl_flow_one: Buffer.from('<p>flow one</p>'),
        upl_flow_two: Buffer.from('<p>flow two</p>'),
      }
      const storage = storageStub(sources)
      const withOwner = {
        ...storage,
        completeUpload: async (sessionId: string) => ({
          data: {
            id: `file_${sessionId}`,
            ownerId: organizationId,
            ownerType: 'organization',
            sourceAppId: '876-projects',
            purpose: 'projects_plan_artifact',
            category: 'attachment',
            audience: 'app',
            status: 'ready',
            contentType: 'text/html',
            sizeBytes:
              sources[sessionId as keyof typeof sources]?.byteLength ?? 0,
          },
          error: null as null,
        }),
      }
      const created = data(
        await artifacts.create(organizationId, projectId, {
          title: 'Flow viz',
          authorExecutionId: author.id,
        })
      )
      const v1 = data(
        await artifacts.createVersion(
          organizationId,
          projectId,
          created.id,
          {
            uploadSessionId: 'upl_flow_one',
            fallbackText: 'Flow fallback',
            searchableSummary: 'Flow summary',
            authorExecutionId: author.id,
          },
          withOwner as never
        )
      )
      const plan = data(
        await plans.create(organizationId, projectId, {
          title: 'Flow plan',
          kind: 'exploration',
          contentFormat: 'richdoc',
          content: {
            schema: '876.richdoc',
            version: 1,
            blocks: [
              {
                id: 'blk_flow1',
                type: 'interactive-html',
                data: {
                  artifactId: created.id,
                  artifactVersion: 1,
                  title: 'Flow viz',
                  description: 'Flow description',
                },
              },
            ],
          },
          authorUserId: 'usr_human',
        })
      )
      const revisionId = plan.page.currentRevisionId ?? ''
      await prisma.run.update({
        where: { id: authorRun.id },
        data: {
          planPageId: plan.id,
          planRevisionId: revisionId,
        },
      })
      const before = await prisma.docsRevision.findUniqueOrThrow({
        where: { id: revisionId },
        include: { sections: { where: { key: 'body' } } },
      })
      const beforeJson = JSON.stringify(before.sections[0]?.contentJson)

      data(
        await artifacts.createVersion(
          organizationId,
          projectId,
          created.id,
          {
            uploadSessionId: 'upl_flow_two',
            fallbackText: 'Flow fallback two',
            searchableSummary: 'Flow summary two',
            expectedVersion: 1,
            authorExecutionId: author.id,
          },
          withOwner as never
        )
      )

      const after = await prisma.docsRevision.findUniqueOrThrow({
        where: { id: revisionId },
        include: { sections: { where: { key: 'body' } } },
      })
      expect(JSON.stringify(after.sections[0]?.contentJson)).toBe(beforeJson)
      const run = await prisma.run.findFirstOrThrow({
        where: { tenantId, planPageId: plan.id },
      })
      expect(run.planRevisionId).toBe(revisionId)
      const pinned = data(
        await artifacts.resolve(organizationId, projectId, created.id, 1)
      )
      expect(pinned.available).toBe(true)
      expect(pinned.contentHash).toBe(v1.contentHash)
      const content = data(
        await artifacts.readContent(
          organizationId,
          projectId,
          created.id,
          1,
          null,
          withOwner as never
        )
      )
      expect(content.bytes.toString()).toBe('<p>flow one</p>')
    })

    it('isolates artifacts across tenants', async () => {
      const created = data(
        await artifacts.create(organizationId, projectId, { title: 'Viz' })
      )
      const otherSuffix = randomUUID()
      const otherTenantId = generateId('tenant')
      const otherOrg = `artifact-org-${otherSuffix}`
      const otherProjectId = generateId('project')
      await prisma.tenant.create({
        data: {
          id: otherTenantId,
          organizationId: otherOrg,
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await prisma.project.create({
        data: {
          id: otherProjectId,
          tenantId: otherTenantId,
          key: 'ART',
          slug: otherSuffix,
          name: 'Other',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      try {
        const seen = await artifacts.retrieve(
          otherOrg,
          otherProjectId,
          created.id
        )
        expect(seen.error?.code).toBe('projects/artifact-not-found')
      } finally {
        await prisma.tenant.delete({ where: { id: otherTenantId } })
      }
    })
  }
)
