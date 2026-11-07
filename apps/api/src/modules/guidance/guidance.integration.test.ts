import { randomUUID } from 'node:crypto'
import { afterAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import { createApp } from '../../application.js'
import { prisma, disconnectDb } from '../../db/index.js'
import { systemGuidanceSeed } from '@876/projects/guidance'
import * as service from './guidance.service.js'
import * as repository from './guidance.repository.js'

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'guidance database and authorization',
  () => {
    const slug = `test-guidance-${randomUUID()}`
    const org = `test-org-${randomUUID()}`
    const tenantId = `test-tenant-${randomUUID()}`
    const seed = systemGuidanceSeed.find(
      (g) => g.artifact.slug === 'projects-core'
    )!
    const app = createApp()
    let artifactId: string
    afterAll(async () => {
      await prisma.$executeRaw`DELETE FROM guidance_delivery_claims WHERE execution_id = ${slug}`
      await prisma.tenant.deleteMany({ where: { id: tenantId } })
      await disconnectDb()
    })

    it('allows only one concurrent delivery claim for a session and digest', async () => {
      const claims = await Promise.all([
        repository.claimDelivery(slug, 'digest'),
        repository.claimDelivery(slug, 'digest'),
      ])
      expect(claims.sort()).toEqual([false, true])
    })

    it('creates a system-only artifact and drafts without publishing', async () => {
      await prisma.tenant.create({
        data: {
          id: tenantId,
          organizationId: org,
          createdAt: 1n,
          updatedAt: 1n,
        },
      })
      const artifact = await repository.create(
        { ...seed.artifact, slug },
        'test-operator'
      )
      artifactId = artifact.id
      const draft = await repository.draft(
        artifact.id,
        seed.revision,
        'test-operator',
        'console'
      )
      expect(draft.revision!.revision).toBe(1)
      expect(
        (await repository.retrievePlatform(slug, 'system', null))!
          .stableRevisionId
      ).toBeNull()
      expect(await service.retrieve(org, slug, { revision: 1 })).toMatchObject({
        code: 'projects/guidance-not-found',
      })
      await expect(
        prisma.$executeRaw`UPDATE guidance_artifacts SET scope_type = 'organization' WHERE id = ${artifact.id}`
      ).rejects.toThrow()
    })
    it('enforces immutable revision rows and concurrent draft numbering', async () => {
      const drafts = await Promise.all(
        [1, 2].map((n) =>
          repository.draft(
            artifactId,
            { ...seed.revision, changeSummary: `edit ${n}` },
            'test-operator',
            'console'
          )
        )
      )
      expect(drafts.map((d) => d.revision!.revision).sort()).toEqual([2, 3])
      await expect(
        prisma.$executeRaw`UPDATE guidance_revisions SET body_markdown = 'tampered' WHERE guidance_id = ${artifactId}`
      ).rejects.toThrow('immutable')
    })
    it('requires canary before stable, audits promotion, and rejects stale pointer writes', async () => {
      const revisions = await repository.revisions(artifactId)
      const latest = revisions[0]!
      expect(
        await repository.release(
          artifactId,
          latest.id,
          'promote-stable',
          'test-operator',
          null
        )
      ).toEqual({ error: 'canary-required' })
      expect(
        await repository.release(
          artifactId,
          latest.id,
          'publish-canary',
          'test-operator',
          null
        )
      ).toHaveProperty('artifact.canaryRevisionId', latest.id)
      expect(
        await repository.release(
          artifactId,
          latest.id,
          'promote-stable',
          'test-operator',
          null
        )
      ).toHaveProperty('artifact.stableRevisionId', latest.id)
      expect(
        await repository.release(
          artifactId,
          latest.id,
          'promote-stable',
          'test-operator',
          null
        )
      ).toEqual({ error: 'conflict' })
      expect(
        await service.retrieve(org, slug, {
          revision: latest.revision,
        })
      ).toHaveProperty('revision.checksum', latest.checksum)
      expect(
        (await repository.audit(artifactId)).map((a) => a.action)
      ).toContain('promote-stable')
      expect(
        await repository.release(
          artifactId,
          null,
          'retire',
          'test-operator',
          latest.id
        )
      ).toEqual({ error: 'protected' })
    })
    it('seed drift cannot overwrite Console ownership or publish revisions', async () => {
      const before = await repository.revisions(artifactId)
      expect(
        await repository.draft(
          artifactId,
          { ...seed.revision, bodyMarkdown: 'changed seed' },
          'system-seed',
          'seed'
        )
      ).toEqual({ drift: true, revision: null })
      expect(await repository.revisions(artifactId)).toEqual(before)
    })
    it('enforces route authentication and rejects future-scope authoring', async () => {
      const base = `/v1/organizations/${org}`
      expect((await request(app).get(`${base}/guidance-admin`)).status).toBe(
        401
      )
      expect(
        (
          await request(app)
            .get(`${base}/guidance-admin/${slug}`)
            .set('x-876-service-token', 'scoped-test-token')
        ).status
      ).toBe(200)
      const bad = await request(app)
        .post(`${base}/guidance-admin`)
        .set('x-876-service-token', 'scoped-test-token')
        .send({
          ...seed.artifact,
          slug: `${slug}-bad`,
          scopeType: 'organization',
          scopeId: 'org_other',
          organizationId: 'org_other',
          ownerType: 'organization',
          ownerId: 'org_other',
        })
      expect(bad.status).toBe(422)
      expect(await repository.candidates('org_other', `${slug}-bad`)).toEqual(
        []
      )
    })
  }
)
