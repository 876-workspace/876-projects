import { createIssueFixture } from '../../../test/issue-fixture.js'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createProjectsOperatorClient } from '@876/projects/operator'
import {
  guidanceApplicabilitySchema,
  guidanceResolveInputSchema,
} from '@876/projects/guidance'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import { createApp } from '../../../application.js'
import { prisma, disconnectDb } from '../../../db/index.js'
import { setProvidersForTest } from '../../../providers/index.js'
import { setServiceAuthenticatorForTests } from '../../../http/scoped-auth.js'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../../test/fake-service-auth.js'
import * as guidanceRepository from '../../guidance/guidance.repository.js'
import * as guidanceService from '../../guidance/guidance.service.js'
import { getBriefContext } from '../delivery.context-service.js'
import { syncBootstrapAiCatalog } from '../../ai-catalog/ai-catalog.seed.js'
import { isProjectsError } from '../../../http/errors.js'

async function resolveOk(...args: Parameters<typeof guidanceService.resolve>) {
  const result = await guidanceService.resolve(...args)
  if (isProjectsError(result))
    throw new Error(`resolve failed: ${result.code} ${result.message}`)
  return result
}

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'Phase 06: publication and refresh end to end integration',
  () => {
    const suffix = randomUUID().replaceAll('-', '')
    const tenantId = `prjten_${suffix}`
    const organizationId = `org_${suffix}`
    const projectId = `prj_${suffix}`
    const issueId = `iss_${suffix}`
    const runId = `imprun_${suffix}`
    const briefId = `impbrf_${suffix}`
    const geminiExecutionId = `agex_gemini_${suffix}`
    const claudeExecutionId = `agex_claude_${suffix}`
    const guideSlug = `google-dev-guide-${suffix}`

    const app = createApp()

    const operator: guidanceRepository.GuidanceActor = {
      actorId: 'app_test_console',
      serviceAppId: 'app_test_console',
      operatorId: 'user_authorized_op',
      operatorName: 'Authorized Operator',
    }

    let artifactId: string
    let r1Id: string
    let r2Id: string

    beforeEach(async () => {
      setProvidersForTest({
        runtimeFeatures: {
          getCapabilities: async () => ({
            modelGuidance: true,
          }),
        },
      } as never)

      setServiceAuthenticatorForTests(
        createFakeServiceAuthenticator({
          'auth-operator-token': {
            ...fakePrincipal({
              scopes: [
                'guidance.read',
                'guidance.draft',
                'guidance.publish',
                'projects.platform.manage',
              ],
            }),
            operator: {
              userId: 'user_authorized_op',
              displayName: 'Authorized Operator',
              permissions: new Set([
                'guidance.read',
                'guidance.draft',
                'guidance.publish',
              ]),
            },
          },
          'denied-operator-token': {
            ...fakePrincipal({ scopes: ['guidance.read'] }),
            operator: {
              userId: 'user_denied_op',
              displayName: 'Denied Operator',
              permissions: new Set(['guidance.read']),
            },
          },
        })
      )
    })

    beforeAll(async () => {
      await syncBootstrapAiCatalog({ apply: true })

      setServiceAuthenticatorForTests(
        createFakeServiceAuthenticator({
          'auth-operator-token': {
            ...fakePrincipal({
              scopes: [
                'guidance.read',
                'guidance.draft',
                'guidance.publish',
                'projects.platform.manage',
              ],
            }),
            operator: {
              userId: 'user_authorized_op',
              displayName: 'Authorized Operator',
              permissions: new Set([
                'guidance.read',
                'guidance.draft',
                'guidance.publish',
              ]),
            },
          },
          'denied-operator-token': {
            ...fakePrincipal({ scopes: ['guidance.read'] }),
            operator: {
              userId: 'user_denied_op',
              displayName: 'Denied Operator',
              permissions: new Set(['guidance.read']),
            },
          },
        })
      )

      const at = BigInt(Math.floor(Date.now() / 1000))

      await prisma.tenant.create({
        data: { id: tenantId, organizationId, createdAt: at, updatedAt: at },
      })

      await prisma.project.create({
        data: {
          id: projectId,
          tenantId,
          key: 'PUBR',
          slug: suffix,
          name: 'Publication Refresh E2E Project',
          createdAt: at,
          updatedAt: at,
        },
      })

      await createIssueFixture({
        data: {
          id: issueId,
          tenantId,
          projectId,
          number: 1,
          identifier: 'PUBR-1',
          title: 'Publication Refresh Test Issue',
          createdAt: at,
          updatedAt: at,
        },
      })

      await prisma.run.create({
        data: {
          id: runId,
          tenantId,
          projectId,
          issueId,
          number: 1,
          title: 'Publication refresh run',
          targets: [],
          status: 'implementing',
          executionPattern: 'direct',
          createdAt: at,
          updatedAt: at,
        },
      })

      await prisma.brief.create({
        data: {
          id: briefId,
          tenantId,
          runId,
          key: 'implement',
          title: 'Implementation brief',
          bodyMarkdown: 'Phase 06 e2e scenario execution',
          kind: 'implementation',
          scopePaths: [],
          forbiddenPaths: [],
          status: 'running',
          createdAt: at,
          updatedAt: at,
        },
      })

      // Gemini worker execution
      await prisma.execution.create({
        data: {
          id: geminiExecutionId,
          tenantId,
          runId,
          briefId,
          role: 'worker',
          modelKey: 'gemini-3.8-flash',
          rawModelIdentifier: 'gemini-3.8-flash',
          harnessKey: 'codex',
          status: 'running',
          startedAt: at,
          createdAt: at,
          updatedAt: at,
        },
      })

      // Claude worker execution
      await prisma.execution.create({
        data: {
          id: claudeExecutionId,
          tenantId,
          runId,
          briefId,
          role: 'worker',
          modelKey: 'claude-opus-5-5',
          rawModelIdentifier: 'claude-opus-5-5',
          harnessKey: 'codex',
          status: 'running',
          startedAt: at,
          createdAt: at,
          updatedAt: at,
        },
      })
    })

    afterAll(async () => {
      setProvidersForTest()
      await prisma.guidanceExposure.deleteMany({
        where: {
          executionId: {
            in: [geminiExecutionId, claudeExecutionId],
          },
        },
      })
      await prisma.guidanceVersion.deleteMany({
        where: { scopeKey: `organization:${organizationId}` },
      })
      await prisma.tenant.deleteMany({ where: { id: tenantId } })
      await disconnectDb()
    })

    it('Step 1: Create model guide targeting developer: google; save draft → stable resolve and projects_context for Gemini execution have no guide', async () => {
      const artifact = await guidanceRepository.create(
        {
          ownerType: 'system',
          ownerId: null,
          organizationId: null,
          locked: false,
          sourceMode: 'projects',
          sourceRepositoryId: null,
          sourcePath: null,
          sourceRevision: null,
          sourceChecksum: null,
          sourceSyncedAt: null,
          protected: false,
          scopeType: 'organization',
          scopeId: organizationId,
          kind: 'model-guide',
          slug: guideSlug,
          name: 'Google Developer Guidance',
          description: 'Instructions targeted at Google models',
        },
        operator
      )
      artifactId = artifact.id

      const draft1 = await guidanceRepository.draft(
        artifact.id,
        {
          enforcement: 'mandatory',
          bodyMarkdown:
            '# Google Instructions R1\nStrict adherence to Google model guidelines.',
          changeSummary: 'r1 initial draft',
          applicability: guidanceApplicabilitySchema.parse({
            modelDevelopers: ['google'],
          }),
          card: {
            summary: 'Google models guide',
            rules: ['Rule G-R1'],
          },
        },
        operator,
        'console'
      )
      r1Id = draft1.revision!.id
      expect(draft1.revision!.revision).toBe(1)

      // Stable resolve: draft is not published, so neither stable nor canary resolve returns it
      const stable1 = await resolveOk(
        organizationId,
        guidanceResolveInputSchema.parse({
          channel: 'stable',
          model: 'gemini-3.8-flash',
        })
      )
      expect(stable1.required.some((g) => g.slug === guideSlug)).toBe(false)
      expect(stable1.recommended.some((g) => g.slug === guideSlug)).toBe(false)
      expect(stable1.optional.some((g) => g.slug === guideSlug)).toBe(false)

      // projects_context for Gemini execution: no guide text
      const ctx1 = await getBriefContext(organizationId, briefId, {
        executionId: geminiExecutionId,
      })
      expect(ctx1.error).toBeNull()
      expect(ctx1.data!.markdown).not.toContain('Google Instructions R1')
      expect(
        ctx1.data!.modelGuidance?.find((g) => g.slug === guideSlug)
      ).toBeUndefined()

      // No exposure rows recorded
      const exposures1 = await prisma.guidanceExposure.findMany({
        where: { executionId: geminiExecutionId },
      })
      expect(exposures1).toHaveLength(0)

      // Draft integrity check: runtime retrieval by revision number rejects unpublished draft
      const unpubRetrieve = await guidanceService.retrieve(
        organizationId,
        guideSlug,
        { revision: 1 }
      )
      expect(unpubRetrieve).toMatchObject({
        code: 'projects/guidance-not-found',
      })
    })

    it('Step 2: Publish canary → canary resolve/preview: guide at r1; stable: none; projects_context (stable): none', async () => {
      const vBefore = await guidanceRepository.publishedVersion(organizationId)

      const relCanary = await guidanceRepository.release(
        artifactId,
        r1Id,
        'publish-canary',
        operator,
        null
      )
      expect(relCanary.error).toBeUndefined()
      expect(relCanary.artifact?.canaryRevisionId).toBe(r1Id)
      expect(relCanary.artifact?.stableRevisionId).toBeNull()

      // Published version increments on canary publication
      const vAfter = await guidanceRepository.publishedVersion(organizationId)
      expect(vAfter).toBe(vBefore + 1)

      // Canary resolve / preview: returns r1 with modelMatch: developer
      const canaryResolve = await resolveOk(
        organizationId,
        guidanceResolveInputSchema.parse({
          channel: 'canary',
          model: 'gemini-3.8-flash',
        })
      )
      const canaryGuide = canaryResolve.required.find(
        (g) => g.slug === guideSlug
      )
      expect(canaryGuide).toBeDefined()
      expect(canaryGuide!.revisionId).toBe(r1Id)
      expect(canaryGuide!.revision).toBe(1)
      expect(canaryGuide!.modelMatch).toBe('developer')

      // Canary resolve for non-matching Claude model: none
      const claudeCanaryResolve = await resolveOk(
        organizationId,
        guidanceResolveInputSchema.parse({
          channel: 'canary',
          model: 'claude-opus-5-5',
        })
      )
      expect(
        claudeCanaryResolve.required.some((g) => g.slug === guideSlug)
      ).toBe(false)

      // Stable resolve: still none
      const stable2 = await resolveOk(
        organizationId,
        guidanceResolveInputSchema.parse({
          channel: 'stable',
          model: 'gemini-3.8-flash',
        })
      )
      expect(stable2.required.some((g) => g.slug === guideSlug)).toBe(false)

      // projects_context for Gemini execution (stable channel only): none
      const ctx2 = await getBriefContext(organizationId, briefId, {
        executionId: geminiExecutionId,
      })
      expect(ctx2.data!.markdown).not.toContain('Google Instructions R1')
      expect(
        ctx2.data!.modelGuidance?.find((g) => g.slug === guideSlug)
      ).toBeUndefined()

      // No exposure rows recorded
      const exposures2 = await prisma.guidanceExposure.findMany({
        where: { executionId: geminiExecutionId },
      })
      expect(exposures2).toHaveLength(0)

      // Now that r1 was published, projects_read resource guidance / retrieveRevision succeeds for preview
      const revPreview = await guidanceService.retrieveRevision(
        organizationId,
        r1Id,
        guideSlug
      )
      expect('revision' in revPreview && revPreview.revision.bodyMarkdown).toBe(
        '# Google Instructions R1\nStrict adherence to Google model guidelines.'
      )

      const server = app.listen(0, '127.0.0.1')
      try {
        await once(server, 'listening')
        const address = server.address()
        if (!address || typeof address === 'string') {
          throw new Error('Expected a local TCP listener')
        }
        const sdk = createProjectsOperatorClient({
          baseUrl: `http://127.0.0.1:${address.port}`,
          credential: {
            headersFor: async () => ({
              data: { 'x-876-service-token': 'auth-operator-token' },
              error: null,
            }),
          },
        })
        const preview = await sdk.guidance.resolve(organizationId, {
          channel: 'canary',
          model: 'gemini-3.8-flash',
        })
        expect(preview.error).toBeNull()
        expect(preview.data?.model).toMatchObject({
          modelKey: 'gemini-3.8-flash',
          modelDeveloper: 'google',
          resolved: true,
        })
        expect(preview.data?.required).toContainEqual(
          expect.objectContaining({
            slug: guideSlug,
            modelMatch: 'developer',
            revisionId: r1Id,
          })
        )

        const body = await sdk.guidanceAdmin.revision(
          organizationId,
          r1Id,
          guideSlug
        )
        expect(body.error).toBeNull()
        expect(body.data?.revision.bodyMarkdown).toContain(
          'Google Instructions R1'
        )
        const missing = await sdk.guidance.retrieve(organizationId, guideSlug, {
          revision: 99,
        })
        expect(missing.error?.code).toBe('projects/guidance-not-found')
      } finally {
        await new Promise<void>((resolve, reject) => {
          server.close((error) => (error ? reject(error) : resolve()))
        })
      }
    })

    it('Step 3: Publish stable → Gemini projects_context contains r1 text (mandatory inline); Claude projects_context does not', async () => {
      const vBefore = await guidanceRepository.publishedVersion(organizationId)

      const relStable = await guidanceRepository.release(
        artifactId,
        r1Id,
        'promote-stable',
        operator,
        null
      )
      expect(relStable.error).toBeUndefined()
      expect(relStable.artifact?.stableRevisionId).toBe(r1Id)

      // Published version increments on stable promotion
      const vAfter = await guidanceRepository.publishedVersion(organizationId)
      expect(vAfter).toBe(vBefore + 1)

      // Gemini projects_context receives r1 text inlined under mandatory section
      const ctx3Gemini = await getBriefContext(organizationId, briefId, {
        executionId: geminiExecutionId,
      })
      expect(ctx3Gemini.error).toBeNull()
      expect(ctx3Gemini.data!.markdown).toContain(
        '## Required instructions for your model (gemini-3.8-flash)'
      )
      expect(ctx3Gemini.data!.markdown).toContain(`### ${guideSlug}@r1`)
      expect(ctx3Gemini.data!.markdown).toContain(
        '# Google Instructions R1\nStrict adherence to Google model guidelines.'
      )

      // Claude projects_context does not receive Google-targeted instructions
      const ctx3Claude = await getBriefContext(organizationId, briefId, {
        executionId: claudeExecutionId,
      })
      expect(ctx3Claude.error).toBeNull()
      expect(ctx3Claude.data!.markdown).not.toContain('Google Instructions R1')
      expect(ctx3Claude.data!.markdown).not.toContain(guideSlug)
      expect(
        ctx3Claude.data!.modelGuidance?.find((g) => g.slug === guideSlug)
      ).toBeUndefined()

      // Verify Exposure rows: Gemini has 1 row recorded, Claude has 0
      const exposures3Gemini = await prisma.guidanceExposure.findMany({
        where: { executionId: geminiExecutionId },
      })
      expect(exposures3Gemini).toHaveLength(1)
      expect(exposures3Gemini[0]!.revisionId).toBe(r1Id)
      expect(exposures3Gemini[0]!.boundary).toBe('brief_context')
      expect(exposures3Gemini[0]!.event).toBe('resolved')

      const exposures3Claude = await prisma.guidanceExposure.findMany({
        where: { executionId: claudeExecutionId },
      })
      expect(exposures3Claude).toHaveLength(0)
    })

    it('Step 4: Edit → r2 draft: still r1 live. Publish r2 → next projects_context shows r2; exposure rows list r1 then r2', async () => {
      // Draft r2
      const draft2 = await guidanceRepository.draft(
        artifactId,
        {
          enforcement: 'mandatory',
          bodyMarkdown:
            '# Google Instructions R2\nUpdated instructions for Google in R2.',
          changeSummary: 'r2 update',
          applicability: guidanceApplicabilitySchema.parse({
            modelDevelopers: ['google'],
          }),
          card: {
            summary: 'Google models guide v2',
            rules: ['Rule G-R2'],
          },
        },
        operator,
        'console'
      )
      r2Id = draft2.revision!.id
      expect(draft2.revision!.revision).toBe(2)

      // Still r1 live in stable resolve
      const stable4Before = await resolveOk(
        organizationId,
        guidanceResolveInputSchema.parse({
          channel: 'stable',
          model: 'gemini-3.8-flash',
        })
      )
      expect(
        stable4Before.required.find((g) => g.slug === guideSlug)!.revisionId
      ).toBe(r1Id)

      // Gemini projects_context still shows r1 text, NOT r2
      const ctx4Before = await getBriefContext(organizationId, briefId, {
        executionId: geminiExecutionId,
      })
      expect(ctx4Before.data!.markdown).toContain(`### ${guideSlug}@r1`)
      expect(ctx4Before.data!.markdown).not.toContain('Google Instructions R2')

      // Publish r2 (canary first, then promote-stable)
      const rel4Canary = await guidanceRepository.release(
        artifactId,
        r2Id,
        'publish-canary',
        operator,
        r1Id
      )
      expect(rel4Canary.error).toBeUndefined()

      const rel4Stable = await guidanceRepository.release(
        artifactId,
        r2Id,
        'promote-stable',
        operator,
        r1Id
      )
      expect(rel4Stable.error).toBeUndefined()

      // Next projects_context refetch immediately shows r2 text
      const ctx4After = await getBriefContext(organizationId, briefId, {
        executionId: geminiExecutionId,
      })
      expect(ctx4After.data!.markdown).toContain(`### ${guideSlug}@r2`)
      expect(ctx4After.data!.markdown).toContain(
        '# Google Instructions R2\nUpdated instructions for Google in R2.'
      )
      expect(ctx4After.data!.markdown).not.toContain('Google Instructions R1')

      // Exposure rows list r1 then r2 in order of delivery
      const exposures4 = await prisma.guidanceExposure.findMany({
        where: { executionId: geminiExecutionId },
        orderBy: { createdAt: 'asc' },
      })
      expect(exposures4).toHaveLength(2)
      expect(exposures4[0]!.revisionId).toBe(r1Id)
      expect(exposures4[1]!.revisionId).toBe(r2Id)
    })

    it('Step 5: Roll back to r1 → next resolution r1. Retire → no resolution', async () => {
      // Roll back stable to r1
      const rollBackResult = await guidanceRepository.release(
        artifactId,
        r1Id,
        'rollback',
        operator,
        r2Id
      )
      expect(rollBackResult.error).toBeUndefined()

      // Next stable resolve returns r1
      const stable5 = await resolveOk(
        organizationId,
        guidanceResolveInputSchema.parse({
          channel: 'stable',
          model: 'gemini-3.8-flash',
        })
      )
      expect(
        stable5.required.find((g) => g.slug === guideSlug)!.revisionId
      ).toBe(r1Id)

      // Next projects_context returns r1
      const ctx5 = await getBriefContext(organizationId, briefId, {
        executionId: geminiExecutionId,
      })
      expect(ctx5.data!.markdown).toContain(`### ${guideSlug}@r1`)
      expect(ctx5.data!.markdown).toContain('# Google Instructions R1')
      expect(ctx5.data!.markdown).not.toContain(`### ${guideSlug}@r2`)

      // Retire the guide
      const retireResult = await guidanceRepository.release(
        artifactId,
        null,
        'retire',
        operator,
        r1Id
      )
      expect(retireResult.error).toBeUndefined()

      // Next resolution: retired guide is excluded
      const stableRetire = await resolveOk(
        organizationId,
        guidanceResolveInputSchema.parse({
          channel: 'stable',
          model: 'gemini-3.8-flash',
        })
      )
      expect(stableRetire.required.some((g) => g.slug === guideSlug)).toBe(
        false
      )

      const ctxRetire = await getBriefContext(organizationId, briefId, {
        executionId: geminiExecutionId,
      })
      expect(ctxRetire.data!.markdown).not.toContain(guideSlug)
      expect(
        ctxRetire.data!.modelGuidance?.find((g) => g.slug === guideSlug)
      ).toBeUndefined()
    })

    it('Step 6: Concurrent editors: second save with stale version is rejected', async () => {
      // Repository level: stale expectedRevisionId yields error: conflict
      const repoConflict = await guidanceRepository.release(
        artifactId,
        r1Id,
        'publish-canary',
        operator,
        'rev_stale_pointer'
      )
      expect(repoConflict).toEqual({ error: 'conflict' })

      // Service level: stale pointer maps to projects/guidance-release-invalid with details.reason: conflict
      const serviceConflict = await guidanceService.release(
        organizationId,
        guideSlug,
        { scopeType: 'organization', scopeId: organizationId },
        {
          action: 'publish-canary',
          revisionId: r1Id,
          expectedRevisionId: 'rev_stale_pointer',
        },
        operator
      )
      expect(serviceConflict).toMatchObject({
        code: 'projects/guidance-release-invalid',
        details: { reason: 'conflict' },
      })

      // HTTP API level: POST .../releases returns 409 Conflict
      const httpConflict = await request(app)
        .post(
          `/v1/organizations/${organizationId}/guidance-admin/${guideSlug}/releases?scopeType=organization&scopeId=${organizationId}`
        )
        .set('x-876-service-token', 'auth-operator-token')
        .send({
          action: 'publish-canary',
          revisionId: r1Id,
          expectedRevisionId: 'rev_stale_pointer',
        })
      expect(httpConflict.status).toBe(409)
      expect(httpConflict.body.error.code).toBe(
        'projects/guidance-release-invalid'
      )
      expect(httpConflict.body.error.details).toEqual({ reason: 'conflict' })
    })

    it('Step 7: Audit history shows operator, revision and action for each step', async () => {
      const auditEntries = await guidanceRepository.audit(artifactId)
      const actions = auditEntries.map((e) => e.action)

      // Verified full lifecycle trail
      expect(actions).toContain('created')
      expect(actions).toContain('drafted')
      expect(actions).toContain('publish-canary')
      expect(actions).toContain('promote-stable')
      expect(actions).toContain('rollback')
      expect(actions).toContain('retire')

      // Every action was stamped with the verified human operator and service app
      expect(
        auditEntries.every(
          (e) =>
            e.operatorId === 'user_authorized_op' &&
            e.operatorName === 'Authorized Operator' &&
            e.serviceAppId === 'app_test_console'
        )
      ).toBe(true)

      // Check revision correlations
      const drafted = auditEntries.filter((e) => e.action === 'drafted')
      expect(drafted.some((e) => e.revisionId === r1Id)).toBe(true)
      expect(drafted.some((e) => e.revisionId === r2Id)).toBe(true)

      const canaryReleases = auditEntries.filter(
        (e) => e.action === 'publish-canary'
      )
      expect(canaryReleases.some((e) => e.revisionId === r1Id)).toBe(true)
      expect(canaryReleases.some((e) => e.revisionId === r2Id)).toBe(true)

      const stableReleases = auditEntries.filter(
        (e) => e.action === 'promote-stable'
      )
      expect(stableReleases.some((e) => e.revisionId === r1Id)).toBe(true)
      expect(stableReleases.some((e) => e.revisionId === r2Id)).toBe(true)

      const rollbacks = auditEntries.filter((e) => e.action === 'rollback')
      expect(rollbacks.some((e) => e.revisionId === r1Id)).toBe(true)

      const retires = auditEntries.filter((e) => e.action === 'retire')
      expect(retires).toHaveLength(1)
      expect(retires[0]!.revisionId).toBeNull()
    })

    it('Step 8: Denied operator cannot draft/publish (API-level)', async () => {
      // Attempt draft without guidance.draft permission
      const badDraft = await request(app)
        .post(
          `/v1/organizations/${organizationId}/guidance-admin/${guideSlug}/revisions?scopeType=organization&scopeId=${organizationId}`
        )
        .set('x-876-service-token', 'denied-operator-token')
        .send({
          enforcement: 'mandatory',
          bodyMarkdown: '# Malicious instructions',
          changeSummary: 'unauthorized draft',
          applicability: guidanceApplicabilitySchema.parse({
            modelDevelopers: ['google'],
          }),
          card: { summary: 'bad', rules: [] },
        })
      expect(badDraft.status).toBe(403)
      expect(badDraft.body.error.code).toBe('projects/forbidden')

      // Attempt release without guidance.publish permission
      const badRelease = await request(app)
        .post(
          `/v1/organizations/${organizationId}/guidance-admin/${guideSlug}/releases?scopeType=organization&scopeId=${organizationId}`
        )
        .set('x-876-service-token', 'denied-operator-token')
        .send({
          action: 'publish-canary',
          revisionId: r1Id,
          expectedRevisionId: null,
        })
      expect(badRelease.status).toBe(403)
      expect(badRelease.body.error.code).toBe('projects/forbidden')

      // Unauthenticated request without service token
      const unauthRelease = await request(app)
        .post(
          `/v1/organizations/${organizationId}/guidance-admin/${guideSlug}/releases?scopeType=organization&scopeId=${organizationId}`
        )
        .send({
          action: 'publish-canary',
          revisionId: r1Id,
          expectedRevisionId: null,
        })
      expect(unauthRelease.status).toBe(401)
    })

    it('Step 9: API/SDK failure during resolve shows failed status, grants no extra access', async () => {
      // Model guidance for a nonexistent or failing execution
      const failedResult = await guidanceService.modelGuidanceForExecution(
        organizationId,
        {
          executionId: 'non_existent_exec',
          projectId,
          workIntent: 'implementation',
        }
      )
      expect(failedResult.status).toBe('failed')
      expect(failedResult.model).toBeNull()
      expect(failedResult.guidance).toEqual([])

      // projects_context for an execution experiencing resolution failure
      const ctxFailed = await getBriefContext(organizationId, briefId, {
        executionId: 'non_existent_exec',
      })
      expect(ctxFailed.error).toBeNull()
      expect(ctxFailed.data!.markdown).toContain(
        'Model guidance unavailable (failed); call projects_context with your model if guidance is required.'
      )
      expect(ctxFailed.data!.modelGuidance).toBeUndefined()

      // No exposures recorded on failure
      const exposuresFailed = await prisma.guidanceExposure.findMany({
        where: { executionId: 'non_existent_exec' },
      })
      expect(exposuresFailed).toHaveLength(0)
    })

    it('Cache and version invalidation: GET /guidance/version sets 5s TTL and increments monotonically on releases', async () => {
      const currentVersion =
        await guidanceRepository.publishedVersion(organizationId)

      const res = await request(app)
        .get(
          `/v1/organizations/${organizationId}/guidance/version?channel=stable`
        )
        .set('x-876-service-token', 'auth-operator-token')

      expect(res.status).toBe(200)
      expect(res.headers['cache-control']).toBe('private, max-age=5')
      expect(res.body.data).toEqual({
        object: 'guidance-version',
        channel: 'stable',
        version: currentVersion,
      })
    })
  }
)
