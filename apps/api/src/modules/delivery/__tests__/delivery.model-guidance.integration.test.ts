import { guidanceApplicabilitySchema } from '@876/projects/guidance'
import { createIssueFixture } from '../../../test/issue-fixture.js'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { prisma, disconnectDb } from '../../../db/index.js'
import { setProvidersForTest } from '../../../providers/index.js'
import * as guidanceRepository from '../../guidance/guidance.repository.js'
import { getBriefContext } from '../delivery.context-service.js'
import { syncBootstrapAiCatalog } from '../../ai-catalog/ai-catalog.seed.js'

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'model guidance runtime delivery integration (#17, #18)',
  () => {
    const suffix = randomUUID().replaceAll('-', '')
    const tenantId = `prjten_${suffix}`
    const organizationId = `org_${suffix}`
    const projectId = `prj_${suffix}`
    const issueId = `iss_${suffix}`
    const runId = `imprun_${suffix}`
    const briefId = `impbrf_${suffix}`
    const orchExecutionId = `agex_orch_${suffix}`
    const worker1ExecutionId = `agex_gemini_${suffix}`
    const worker2ExecutionId = `agex_claude_${suffix}`

    let geminiRevisionId: string
    let anthropicRevisionId: string

    // The Prisma column defaults, written out because the repository takes parsed input.
    const modelGuideDefaults = {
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
    } as const

    const operator: guidanceRepository.GuidanceActor = {
      actorId: 'app_test_console',
      serviceAppId: 'app_test_console',
      operatorId: 'user_test_operator',
      operatorName: 'Test Operator',
    }

    beforeEach(async () => {
      setProvidersForTest({
        runtimeFeatures: {
          getCapabilities: async () => ({
            modelGuidance: true,
          }),
        },
      } as never)
    })

    beforeAll(async () => {
      await syncBootstrapAiCatalog({ apply: true })
      // The seed records no developer for a model; the catalogue sync does, and
      // developer-targeted guides match on it.
      for (const [key, developerOrgKey] of [
        ['gemini-3.8-flash', 'google'],
        ['claude-opus-5-5', 'anthropic'],
      ] as const)
        await prisma.aiModel.update({
          where: { key },
          data: { developerOrgKey },
        })

      const at = BigInt(Math.floor(Date.now() / 1000))

      await prisma.tenant.create({
        data: { id: tenantId, organizationId, createdAt: at, updatedAt: at },
      })

      await prisma.project.create({
        data: {
          id: projectId,
          tenantId,
          key: 'GUIDE',
          slug: suffix,
          name: 'Model Guidance Project',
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
          identifier: 'GUIDE-1',
          title: 'Guidance Delivery Test',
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
          title: 'Model guidance run',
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
          bodyMarkdown: 'Build from research',
          kind: 'implementation',
          scopePaths: [],
          forbiddenPaths: [],
          status: 'running',
          createdAt: at,
          updatedAt: at,
        },
      })

      // Orchestrator Execution running OpenAI / gpt-4o
      await prisma.execution.create({
        data: {
          id: orchExecutionId,
          tenantId,
          runId,
          briefId,
          role: 'orchestrator',
          modelKey: 'gpt-4o',
          rawModelIdentifier: 'openai/gpt-4o',
          harnessKey: 'codex',
          status: 'running',
          startedAt: at,
          createdAt: at,
          updatedAt: at,
        },
      })

      // Worker 1 Execution running Gemini (Google)
      await prisma.execution.create({
        data: {
          id: worker1ExecutionId,
          tenantId,
          runId,
          briefId,
          role: 'worker',
          parentExecutionId: orchExecutionId,
          modelKey: 'gemini-3.8-flash',
          rawModelIdentifier: 'gemini-3.8-flash',
          harnessKey: 'codex',
          status: 'running',
          startedAt: at,
          createdAt: at,
          updatedAt: at,
        },
      })

      // Worker 2 Execution running Claude (Anthropic)
      await prisma.execution.create({
        data: {
          id: worker2ExecutionId,
          tenantId,
          runId,
          briefId,
          role: 'worker',
          parentExecutionId: orchExecutionId,
          modelKey: 'claude-opus-5-5',
          rawModelIdentifier: 'claude-opus-5-5',
          harnessKey: 'codex',
          status: 'running',
          startedAt: at,
          createdAt: at,
          updatedAt: at,
        },
      })

      // Create Gemini targeted guide (specific model match)
      const geminiArtifact = await guidanceRepository.create(
        {
          ...modelGuideDefaults,
          scopeType: 'organization',
          scopeId: organizationId,
          kind: 'model-guide',
          slug: `models/gemini-worker-${suffix}`,
          name: 'Gemini Worker Instructions',
          description: 'Instructions targeted at Gemini',
        },
        operator
      )
      const geminiDraft = await guidanceRepository.draft(
        geminiArtifact.id,
        {
          enforcement: 'mandatory',
          bodyMarkdown:
            '# Gemini Worker Instructions\nUse Google search and tools carefully.',
          changeSummary: 'v1',
          applicability: guidanceApplicabilitySchema.parse({
            models: ['gemini-3.8-flash'],
          }),
          card: {
            summary: 'Instructions for Gemini models',
            rules: ['Rule G1', 'Rule G2'],
          },
        },
        operator,
        'console'
      )
      geminiRevisionId = geminiDraft.revision!.id
      await guidanceRepository.release(
        geminiArtifact.id,
        geminiRevisionId,
        'publish-canary',
        operator,
        null
      )
      const rel1 = await guidanceRepository.release(
        geminiArtifact.id,
        geminiRevisionId,
        'promote-stable',
        operator,
        null
      )
      if ('error' in rel1)
        throw new Error(`Gemini release error: ${rel1.error}`)

      // Create Anthropic targeted guide (developer match)
      const anthropicArtifact = await guidanceRepository.create(
        {
          ...modelGuideDefaults,
          scopeType: 'organization',
          scopeId: organizationId,
          kind: 'model-guide',
          slug: `models/anthropic-worker-${suffix}`,
          name: 'Anthropic Worker Instructions',
          description: 'Instructions targeted at Anthropic models',
        },
        operator
      )
      const anthropicDraft = await guidanceRepository.draft(
        anthropicArtifact.id,
        {
          enforcement: 'mandatory',
          bodyMarkdown:
            '# Anthropic Worker Instructions\nFormat XML tags correctly.',
          changeSummary: 'v1',
          applicability: guidanceApplicabilitySchema.parse({
            modelDevelopers: ['anthropic'],
          }),
          card: {
            summary: 'Instructions for Anthropic models',
            rules: ['Rule A1', 'Rule A2'],
          },
        },
        operator,
        'console'
      )
      anthropicRevisionId = anthropicDraft.revision!.id
      await guidanceRepository.release(
        anthropicArtifact.id,
        anthropicRevisionId,
        'publish-canary',
        operator,
        null
      )
      const rel2 = await guidanceRepository.release(
        anthropicArtifact.id,
        anthropicRevisionId,
        'promote-stable',
        operator,
        null
      )
      if ('error' in rel2)
        throw new Error(`Anthropic release error: ${rel2.error}`)
      // A full catalogue sync: slow on a loaded machine.
    }, 60_000)

    afterAll(async () => {
      setProvidersForTest()
      await prisma.guidanceExposure.deleteMany({
        where: {
          executionId: {
            in: [orchExecutionId, worker1ExecutionId, worker2ExecutionId],
          },
        },
      })
      await prisma.tenant.deleteMany({ where: { id: tenantId } })
      await disconnectDb()
    })

    it('Gemini execution gets Gemini-targeted guide while orchestrator uses another provider (#17)', async () => {
      const result = await getBriefContext(organizationId, briefId, {
        executionId: worker1ExecutionId,
      })

      expect(result.error).toBeNull()
      expect(result.data).not.toBeNull()

      const guides = result.data!.modelGuidance ?? []
      expect(
        guides.some((g) => g.slug === `models/gemini-worker-${suffix}`)
      ).toBe(true)
      expect(
        guides.some((g) => g.slug === `models/anthropic-worker-${suffix}`)
      ).toBe(false)

      expect(result.data!.markdown).toContain(
        '## Required instructions for your model (gemini-3.8-flash)'
      )
      expect(result.data!.markdown).toContain(
        `### models/gemini-worker-${suffix}@r1`
      )
      expect(result.data!.markdown).toContain(
        '# Gemini Worker Instructions\nUse Google search and tools carefully.'
      )
      expect(result.data!.markdown).not.toContain(
        '# Anthropic Worker Instructions'
      )

      // Verify Exposure was recorded in database
      const exposures = await prisma.guidanceExposure.findMany({
        where: { executionId: worker1ExecutionId },
      })
      expect(exposures).toHaveLength(1)
      expect(exposures[0]!.revisionId).toBe(geminiRevisionId)
      expect(exposures[0]!.boundary).toBe('brief_context')
      expect(exposures[0]!.event).toBe('resolved')
    })

    it('Claude execution gets Anthropic-wide guide while orchestrator uses another provider (#18)', async () => {
      const result = await getBriefContext(organizationId, briefId, {
        executionId: worker2ExecutionId,
      })

      expect(result.error).toBeNull()
      expect(result.data).not.toBeNull()

      const guides = result.data!.modelGuidance ?? []
      expect(
        guides.some((g) => g.slug === `models/anthropic-worker-${suffix}`)
      ).toBe(true)
      expect(
        guides.some((g) => g.slug === `models/gemini-worker-${suffix}`)
      ).toBe(false)

      expect(result.data!.markdown).toContain(
        '## Required instructions for your model (claude-opus-5-5)'
      )
      expect(result.data!.markdown).toContain(
        `### models/anthropic-worker-${suffix}@r1`
      )
      expect(result.data!.markdown).toContain(
        '# Anthropic Worker Instructions\nFormat XML tags correctly.'
      )
      expect(result.data!.markdown).not.toContain(
        '# Gemini Worker Instructions'
      )

      // Verify Exposure was recorded in database
      const exposures = await prisma.guidanceExposure.findMany({
        where: { executionId: worker2ExecutionId },
      })
      expect(exposures).toHaveLength(1)
      expect(exposures[0]!.revisionId).toBe(anthropicRevisionId)
      expect(exposures[0]!.boundary).toBe('brief_context')
    })

    it('exposure writing is idempotent upon repeated context pulls', async () => {
      await getBriefContext(organizationId, briefId, {
        executionId: worker1ExecutionId,
      })

      const count = await prisma.guidanceExposure.count({
        where: { executionId: worker1ExecutionId },
      })
      expect(count).toBe(1)
    })
  }
)
