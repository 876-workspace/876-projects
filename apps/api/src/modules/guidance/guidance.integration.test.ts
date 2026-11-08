import { randomUUID } from 'node:crypto'
import { afterAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import { createApp } from '../../application.js'
import { prisma, disconnectDb } from '../../db/index.js'
import { setServiceAuthenticatorForTests } from '../../http/scoped-auth.js'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../providers/core/service-auth/fake.js'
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
    const operator: repository.GuidanceActor = {
      actorId: 'app_test_console',
      serviceAppId: 'app_test_console',
      operatorId: 'user_test_operator',
      operatorName: 'Test Operator',
    }
    afterAll(async () => {
      await prisma.$executeRaw`DELETE FROM guidance_delivery_claims WHERE execution_id = ${slug}`
      // Revisions are immutable, so test artifacts stay behind in the isolated test database.
      await prisma.guidanceVersion.deleteMany({
        where: { scopeKey: { in: [`organization:${org}`] } },
      })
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
        operator
      )
      artifactId = artifact.id
      const draft = await repository.draft(
        artifact.id,
        seed.revision,
        operator,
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
            operator,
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
          operator,
          null
        )
      ).toEqual({ error: 'canary-required' })
      expect(
        await repository.release(
          artifactId,
          latest.id,
          'publish-canary',
          operator,
          null
        )
      ).toHaveProperty('artifact.canaryRevisionId', latest.id)
      expect(
        await repository.release(
          artifactId,
          latest.id,
          'promote-stable',
          operator,
          null
        )
      ).toHaveProperty('artifact.stableRevisionId', latest.id)
      expect(
        await repository.release(
          artifactId,
          latest.id,
          'promote-stable',
          operator,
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
          operator,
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
          repository.serviceActor('system-seed'),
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
      setServiceAuthenticatorForTests(
        createFakeServiceAuthenticator({
          'draft-operator-token': {
            ...fakePrincipal({ scopes: ['guidance.draft'] }),
            operator: {
              userId: 'user_test_operator',
              displayName: 'Test Operator',
              permissions: new Set(['guidance.draft']),
            },
          },
        })
      )
      const bad = await request(app)
        .post(`${base}/guidance-admin`)
        .set('x-876-service-token', 'draft-operator-token')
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
    it('release actions advance the version once and never twice on a retry', async () => {
      const before = await repository.publishedVersion(org)
      const drafted = await repository.draft(
        artifactId,
        { ...seed.revision, changeSummary: 'for version test' },
        operator,
        'console'
      )
      const target = drafted.revision!.id
      const current = await repository.retrievePlatform(slug, 'system', null)
      const first = await repository.release(
        artifactId,
        target,
        'publish-canary',
        operator,
        current!.canaryRevisionId
      )
      expect(first.error).toBeUndefined()
      expect(await repository.publishedVersion(org)).toBe(before + 1)
      // Retrying with the pre-write pointer conflicts and changes nothing.
      const retry = await repository.release(
        artifactId,
        target,
        'publish-canary',
        operator,
        current!.canaryRevisionId
      )
      expect(retry).toEqual({ error: 'conflict' })
      // Re-asserting the live revision is a successful no-op.
      const noop = await repository.release(
        artifactId,
        target,
        'publish-canary',
        operator,
        target
      )
      expect(noop.error).toBeUndefined()
      expect(await repository.publishedVersion(org)).toBe(before + 1)
      const stale = await repository.release(
        artifactId,
        target,
        'rollback',
        operator,
        'rev_stale'
      )
      expect(stale).toEqual({ error: 'conflict' })
      expect(await repository.publishedVersion(org)).toBe(before + 1)
      expect(
        (await repository.audit(artifactId)).filter(
          (e) => e.action === 'publish-canary' && e.revisionId === target
        )
      ).toHaveLength(1)
    })
    it('keeps organization counters apart from the platform counter', async () => {
      const otherOrg = `test-org-${randomUUID()}`
      const orgBefore = await repository.publishedVersion(org)
      const otherBefore = await repository.publishedVersion(otherOrg)
      const orgArtifact = await repository.create(
        {
          ...seed.artifact,
          slug: `${slug}-orgcounter`,
          kind: 'rule',
          protected: false,
          scopeType: 'organization',
          scopeId: otherOrg,
          organizationId: otherOrg,
          ownerType: 'organization',
          ownerId: otherOrg,
        },
        operator
      )
      const rev = await repository.draft(
        orgArtifact.id,
        seed.revision,
        operator,
        'console'
      )
      await repository.release(
        orgArtifact.id,
        rev.revision!.id,
        'publish-canary',
        operator,
        null
      )
      expect(await repository.publishedVersion(otherOrg)).toBe(otherBefore + 1)
      // Another organization's release never moves this organization's signal.
      expect(await repository.publishedVersion(org)).toBe(orgBefore)
      await prisma.guidanceVersion.deleteMany({
        where: { scopeKey: `organization:${otherOrg}` },
      })
    })
    it('audits the verified operator and refuses writes without publish permission', async () => {
      const base = `/v1/organizations/${org}`
      const forbidden = await request(app)
        .post(`${base}/guidance-admin/${slug}/releases`)
        .set('x-876-service-token', 'scoped-test-token')
        .set('x-projects-actor-user-id', 'user_spoofed')
        .send({ action: 'retire', revisionId: null, expectedRevisionId: null })
      expect(forbidden.status).toBe(403)
      const entries = await repository.audit(artifactId)
      expect(entries.some((e) => e.operatorId === 'user_spoofed')).toBe(false)
      expect(
        entries.every(
          (e) =>
            e.operatorId === 'user_test_operator' &&
            e.serviceAppId === 'app_test_console'
        )
      ).toBe(true)
    })
    it('records the verified operator and service app for an HTTP release', async () => {
      const base = `/v1/organizations/${org}`
      setServiceAuthenticatorForTests(
        createFakeServiceAuthenticator({
          'publish-operator-token': {
            ...fakePrincipal({ scopes: ['guidance.publish'] }),
            operator: {
              userId: 'user_publisher',
              displayName: 'Publisher',
              permissions: new Set(['guidance.publish']),
            },
          },
        })
      )
      const slugArtifact = await repository.create(
        {
          ...seed.artifact,
          slug: `${slug}-http`,
          kind: 'rule',
          protected: false,
        },
        operator
      )
      const rev = await repository.draft(
        slugArtifact.id,
        seed.revision,
        operator,
        'console'
      )
      const before = await repository.publishedVersion(org)
      const res = await request(app)
        .post(`${base}/guidance-admin/${slug}-http/releases`)
        .set('x-876-service-token', 'publish-operator-token')
        .set('x-projects-actor-user-id', 'user_spoofed')
        .send({
          action: 'publish-canary',
          revisionId: rev.revision!.id,
          expectedRevisionId: null,
        })
      expect(res.status).toBe(200)
      expect(await repository.publishedVersion(org)).toBe(before + 1)
      const entry = (await repository.audit(slugArtifact.id)).find(
        (e) => e.action === 'publish-canary'
      )
      expect(entry).toMatchObject({
        operatorId: 'user_publisher',
        operatorName: 'Publisher',
        serviceAppId: expect.any(String),
      })
      expect(entry!.operatorId).not.toBe('user_spoofed')
    })
    it('isolates system and organization edits when both scopes share a slug', async () => {
      const sharedSlug = `${slug}-shared`
      const sysArtifact = await repository.create(
        {
          ...seed.artifact,
          slug: sharedSlug,
          kind: 'rule',
          protected: false,
          scopeType: 'system',
          scopeId: null,
          organizationId: null,
          ownerType: 'system',
          ownerId: null,
        },
        operator
      )
      const orgArtifact = await repository.create(
        {
          ...seed.artifact,
          slug: sharedSlug,
          kind: 'rule',
          protected: false,
          scopeType: 'organization',
          scopeId: org,
          organizationId: org,
          ownerType: 'organization',
          ownerId: org,
        },
        operator
      )
      await service.draft(
        org,
        sharedSlug,
        { scopeType: 'organization', scopeId: org },
        { ...seed.revision, bodyMarkdown: '# Org body', changeSummary: 'org' },
        operator
      )
      await service.draft(
        org,
        sharedSlug,
        { scopeType: 'system', scopeId: null },
        { ...seed.revision, bodyMarkdown: '# Sys body', changeSummary: 'sys' },
        operator
      )
      const sysRevs = await repository.revisions(sysArtifact.id)
      const orgRevs = await repository.revisions(orgArtifact.id)
      expect(sysRevs).toHaveLength(1)
      expect(sysRevs[0]!.bodyMarkdown).toBe('# Sys body')
      expect(orgRevs).toHaveLength(1)
      expect(orgRevs[0]!.bodyMarkdown).toBe('# Org body')
    })
  }
)
