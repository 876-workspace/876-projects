import { createIssueFixture } from '../../../test/issue-fixture.js'
import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  docsApplyPatchInputSchema,
  docsCollectorSnapshotSchema,
} from '@876/projects/contracts'
import { fingerprintJsonContract } from '@876/projects/fingerprints'
import { prisma, disconnectDb } from '../../../db/index.js'
import { generateId } from '../../../platform/ids.js'
import { applyDocsOperation } from '../docs.apply.js'
import { publishDraft } from '../docs.revisions.js'
import { retrieveDetail, listNav } from '../docs.reads.js'
import { readDocsArea } from '../docs.area.js'
import {
  collectReference,
  annotateError as annotateErrorWithEvidence,
} from '../docs.collectors.js'
import type { ErrorAnnotationPatch } from '@876/projects/contracts'
const annotateError = (
  org: string,
  project: string,
  code: string,
  annotation: ErrorAnnotationPatch
) =>
  annotateErrorWithEvidence(org, project, code, {
    annotation,
    evidence: { origin: 'agent-inferred' },
  })
import { observeProjectSource } from '../../software/software.sources.js'
import {
  recordDocsCheckpoint,
  finalizeRunDocs,
  pendingObservation,
} from '../docs.reflex.js'
import { getProjectConfig } from '../docs.project-config.js'

describe.runIf(process.env.PROJECTS_DOCS_DB_TESTS === '1')(
  'Progressive Docs without repositories',
  () => {
    let tenantId: string, projectId: string, organizationId: string
    const now = BigInt(Math.floor(Date.now() / 1000))
    beforeEach(async () => {
      tenantId = generateId('tenant')
      projectId = generateId('project')
      organizationId = `progressive-${randomUUID()}`
      await prisma.tenant.create({
        data: { id: tenantId, organizationId, createdAt: now, updatedAt: now },
      })
      await prisma.project.create({
        data: {
          id: projectId,
          tenantId,
          key: 'BILL',
          slug: organizationId,
          name: 'Billing',
          createdAt: now,
          updatedAt: now,
        },
      })
    })
    afterEach(async () => {
      await prisma.tenant.delete({ where: { id: tenantId } })
    })
    afterAll(disconnectDb)

    async function completedRun() {
      const issueId = generateId('issue'),
        runId = generateId('run')
      await createIssueFixture({
        data: {
          id: issueId,
          tenantId,
          projectId,
          number: 1,
          identifier: 'BILL-1',
          title: 'Change late fees',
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
          title: 'Change late fees',
          result: 'completed',
          targets: [],
          createdAt: now,
          updatedAt: now,
        },
      })
      return runId
    }

    it('keeps refactors and speculation from publishing authored changes at completion', async () => {
      await createLateFees()
      const runId = await completedRun()
      const before = await prisma.docsRevision.count({ where: { projectId } })
      const checkpoint = await recordDocsCheckpoint(organizationId, projectId, {
        runId,
        checkpoint: 'completion',
        changes: [],
        paths: ['billing/late-fee.ts'],
        topics: ['Late Fees'],
        intent: 'implementation',
        implemented: true,
      })
      expect(checkpoint.data).toMatchObject({
        dirty: false,
        additionalMcpCalls: 0,
      })
      await finalizeRunDocs(organizationId, projectId, runId)
      expect(await prisma.docsRevision.count({ where: { projectId } })).toBe(
        before
      )
      const state = await prisma.docsReflexState.findFirstOrThrow({
        where: { runId },
      })
      expect(state).toMatchObject({
        dirty: false,
        status: 'reviewed-no-change',
        metrics: {
          pagesCreated: 0,
          sectionsModified: 0,
          additionalMcpCalls: 0,
        },
      })
    })

    it('publishes a collected canonical OpenAPI contract at Run completion and composes Project capabilities', async () => {
      const runId = await completedRun()
      const source = await observeProjectSource(organizationId, projectId, {
        key: 'api',
        kind: 'workspace',
        rootPath: '',
        vcs: null,
        packageIdentity: null,
        manifests: [
          {
            path: 'package.json',
            dependencies: ['next', 'express', 'bullmq', '@prisma/client'],
            language: 'TypeScript',
          },
        ],
        trust: 'client-observed',
        observedAt: Number(now),
      })
      const document = {
        openapi: '3.1.0',
        info: { title: 'Billing API', version: '1' },
        paths: {
          '/invoices/{id}/late-fee': {
            post: {
              operationId: 'assessLateFee',
              responses: { '200': { description: 'Assessed' } },
            },
          },
        },
        components: { schemas: { Assessment: { type: 'object' } } },
      }
      const payload = {
        title: 'Billing API',
        document,
        operations: [
          {
            operationId: 'assessLateFee',
            method: 'POST',
            path: '/invoices/{id}/late-fee',
            responses: { '200': { description: 'Assessed' } },
          },
        ],
      }
      const snapshot = docsCollectorSnapshotSchema.parse({
        collectorKey: 'openapi',
        collectorVersion: '1',
        sourceId: source.data!.id,
        sourcePath: 'openapi.json',
        trust: 'client-observed',
        observedRevision: null,
        collectedAt: Number(now),
        payload,
        fingerprint: fingerprintJsonContract('collector-snapshot', payload)
          .fingerprint,
      })
      const checkpoint = await recordDocsCheckpoint(organizationId, projectId, {
        runId,
        checkpoint: 'completion',
        changes: ['endpoint'],
        paths: ['openapi.json'],
        topics: ['Late Fees'],
        intent: 'implementation',
        implemented: true,
        references: [snapshot],
      })
      expect(checkpoint.error).toBeNull()
      expect((await listNav(organizationId, projectId)).data).toEqual([])
      expect(
        (
          await finalizeRunDocs(
            organizationId,
            projectId,
            runId,
            'unobserved-merge-sha'
          )
        )?.status
      ).toBe('needs-attention')
      expect((await listNav(organizationId, projectId)).data).toEqual([])
      await finalizeRunDocs(organizationId, projectId, runId)
      const page = (
        await retrieveDetail(organizationId, projectId, 'api/reference')
      ).data!
      expect(page.sections[0]?.generated?.snapshot).toMatchObject({ document })
      expect(page.publication).toMatchObject({
        boundary: 'run-completion',
        revision: null,
      })
      const config = (await getProjectConfig(organizationId, projectId)).data!
      expect(config.archetypes).toEqual(
        expect.arrayContaining(['ui-first', 'api-first', 'service'])
      )
      expect(
        (await prisma.docsReflexState.findFirstOrThrow({ where: { runId } }))
          .status
      ).toBe('updated')
      const revisions = await prisma.docsRevision.count({
        where: { projectId },
      })
      await finalizeRunDocs(organizationId, projectId, runId)
      expect(await prisma.docsRevision.count({ where: { projectId } })).toBe(
        revisions
      )
    })

    it('preserves failed final reference observations without publishing an older snapshot', async () => {
      const runId = await completedRun()
      const source = await observeProjectSource(organizationId, projectId, {
        key: 'api',
        kind: 'workspace',
        rootPath: '',
        vcs: null,
        packageIdentity: null,
        manifests: [],
        trust: 'client-observed',
        observedAt: Number(now),
      })
      const payload = { title: 'Billing API', operations: [] }
      const snapshot = docsCollectorSnapshotSchema.parse({
        collectorKey: 'openapi',
        collectorVersion: '1',
        sourceId: source.data!.id,
        sourcePath: 'openapi.json',
        trust: 'client-observed',
        observedRevision: null,
        collectedAt: Number(now),
        payload,
        fingerprint: fingerprintJsonContract('collector-snapshot', payload)
          .fingerprint,
      })
      const checkpoint = {
        runId,
        checkpoint: 'segment' as const,
        changes: ['endpoint' as const],
        paths: ['openapi.json'],
        topics: [],
        intent: 'implementation' as const,
        implemented: true,
        references: [snapshot],
      }
      await recordDocsCheckpoint(organizationId, projectId, checkpoint)
      expect(
        (await pendingObservation(organizationId, projectId, runId)).data
          ?.references
      ).toEqual([
        {
          sourceId: snapshot.sourceId,
          sourcePath: 'openapi.json',
          collectorKey: 'openapi',
        },
      ])
      await recordDocsCheckpoint(organizationId, projectId, {
        ...checkpoint,
        checkpoint: 'completion',
        references: [],
        referenceFailures: [`${snapshot.sourceId}:openapi:openapi.json`],
      })
      const result = await finalizeRunDocs(organizationId, projectId, runId)
      expect(result?.status).toBe('needs-attention')
      expect((await listNav(organizationId, projectId)).data).toEqual([])
      expect(
        (await prisma.docsReflexState.findFirstOrThrow({ where: { runId } }))
          .dirty
      ).toBe(true)
    })

    async function createLateFees() {
      const provenance = {
        origin: 'code-derived',
        trust: 'client-observed',
        sources: [
          {
            path: 'apps/billing-api/src/modules/documents/repositories/invoice-preferences/late-fee.ts',
            revision: '4d53051eb15b1c5276492c1a90ebf3ca140849c1',
          },
        ],
        verifiedAt: Number(now),
      }
      let parentPageId: string | null = null,
        parentEntityId: string | null = null
      for (const category of [
        { key: 'product', title: 'Product', kind: 'application' },
        { key: 'product/billing', title: 'Billing', kind: 'product-area' },
      ]) {
        const categoryEntity: { id: string } =
          await prisma.softwareEntity.create({
            data: {
              id: generateId('softwareEntity'),
              tenantId,
              projectId,
              key: category.key.replaceAll('/', '-'),
              name: category.title,
              kind: category.kind,
              parentEntityId,
              createdAt: now,
              updatedAt: now,
            },
          })
        const categoryDraft = await applyDocsOperation(
          organizationId,
          projectId,
          docsApplyPatchInputSchema.parse({
            operation: 'patch',
            createPage: {
              key: category.key,
              title: category.title,
              summary:
                category.title === 'Product'
                  ? 'Software behavior and product concepts.'
                  : 'Invoice behavior and financial rules.',
              entityId: categoryEntity.id,
              parentPageId,
              mode: 'overview',
              audience: 'developer',
            },
            draftedBy: { kind: 'execution', id: 'learning' },
            sections: [
              {
                key: 'purpose',
                title: 'Overview',
                order: 0,
                owner: 'authored',
                bodyMarkdown:
                  category.title === 'Product'
                    ? 'Product documentation explains the software’s durable behavior.'
                    : 'Billing owns invoice assessment and financial behavior.',
                provenance,
              },
            ],
          })
        )
        if (!categoryDraft.data || categoryDraft.data.operation !== 'patch')
          throw new Error(JSON.stringify(categoryDraft.error))
        expect(
          (
            await publishDraft(
              organizationId,
              projectId,
              categoryDraft.data.revisionId,
              {
                mergeRevision: null,
                publicationBoundary: 'workspace-observation',
                publicationRevision: null,
              }
            )
          ).error
        ).toBeNull()
        parentPageId = categoryDraft.data.pageId
        parentEntityId = categoryEntity.id
      }
      const entity = await prisma.softwareEntity.create({
        data: {
          id: generateId('softwareEntity'),
          tenantId,
          projectId,
          key: 'late-fees',
          name: 'Late Fees',
          kind: 'feature',
          profile: 'business-rule',
          parentEntityId,
          createdAt: now,
          updatedAt: now,
        },
      })
      const patch = docsApplyPatchInputSchema.parse({
        operation: 'patch',
        createPage: {
          key: 'product/billing/late-fees',
          title: 'Late Fees',
          summary:
            'Eligibility, calculation and configuration for overdue invoice fees.',
          entityId: entity.id,
          parentPageId,
          mode: 'explanation',
          audience: 'developer',
        },
        draftedBy: { kind: 'execution', id: 'learning' },
        sections: [
          {
            key: 'purpose',
            title: 'Overview',
            bodyMarkdown:
              'Late Fees creates at most one fee invoice for an eligible overdue invoice. The assessment records the policy used.',
            order: 0,
            owner: 'authored',
            provenance,
          },
          {
            key: 'conditions',
            title: 'Conditions',
            bodyMarkdown:
              'Late fees must be enabled. The invoice must be overdue with a positive remaining balance and a due date at or before the assessment time minus the configured grace days. Exempt customers, fee invoices and invoices already assessed are excluded. Eligibility is rechecked inside the transaction.',
            order: 1,
            owner: 'authored',
            provenance,
          },
          {
            key: 'calculation',
            title: 'Calculation',
            bodyMarkdown:
              'A fixed fee uses lateFeeAmount in minor currency units. A percentage fee multiplies the remaining balance by lateFeePercent and rounds half up to a minor unit. Nonpositive balances and nonpositive percentages yield zero.',
            order: 2,
            owner: 'authored',
            provenance,
          },
          {
            key: 'configuration',
            title: 'Configuration',
            bodyMarkdown:
              'lateFeesEnabled controls assessment. lateFeeGraceDays controls eligibility. lateFeeCalculationType selects FIXED or PERCENTAGE. lateFeeAmount and lateFeePercent supply the charge. lateFeeGenerateAsDraft selects a DRAFT invoice instead of OPEN. Each assessment processes at most 500 candidates and reports hasMore.',
            order: 3,
            owner: 'authored',
            provenance,
          },
          {
            key: 'examples',
            title: 'Examples',
            bodyMarkdown:
              'For an agent-created example, a remaining balance of 10000 minor units at 2 percent yields a fee of 200 minor units. This is an illustrative calculation, not a configured project default.',
            order: 4,
            owner: 'authored',
            provenance: { ...provenance, exampleOrigin: 'agent-created' },
          },
          {
            key: 'edge-cases',
            title: 'Edge cases',
            bodyMarkdown:
              'A missing fixed amount yields zero. Customer exemptions and existing assessments prevent duplicate fees. Fee invoices are excluded from assessment. A transaction rechecks eligibility before creating the fee invoice.',
            order: 5,
            owner: 'authored',
            provenance,
          },
          {
            key: 'related-concepts',
            title: 'Related concepts',
            bodyMarkdown:
              'Invoice preferences supply the policy. Invoice status and remaining balance determine eligibility. The resulting fee invoice retains the original currency and customer snapshots.',
            order: 6,
            owner: 'authored',
            provenance,
          },
        ],
      })
      const result = await applyDocsOperation(organizationId, projectId, patch)
      expect(result.error).toBeNull()
      if (!result.data || result.data.operation !== 'patch')
        throw new Error('Expected learning draft')
      const published = await publishDraft(
        organizationId,
        projectId,
        result.data.revisionId,
        {
          mergeRevision: null,
          publicationBoundary: 'workspace-observation',
          publicationRevision: null,
        }
      )
      expect(published.error).toBeNull()
      expect(published.data).toMatchObject({
        publicationBoundary: 'workspace-observation',
        publicationRevision: null,
        mergeRevision: null,
      })
      return result.data
    }

    it('opens empty Docs with no sources and learns Late Fees using only supported evidence', async () => {
      expect((await listNav(organizationId, projectId)).data).toEqual([])
      const created = await createLateFees()
      const learned = await readDocsArea(organizationId, projectId, {
        topic: 'Late Fees',
        scopeHints: [],
      })
      expect(learned.error).toBeNull()
      expect(learned.data?.pages).toHaveLength(1)
      const prose = learned
        .data!.pages[0]!.sections.map((section) => section.bodyMarkdown)
        .join('\n')
      for (const fact of [
        'positive remaining balance',
        'Exempt customers',
        'rounds half up',
        'lateFeeGraceDays',
        '500 candidates',
      ])
        expect(prose).toContain(fact)
      expect(learned.data!.pages[0]!.sections[0]!.provenance?.origin).toBe(
        'code-derived'
      )
      expect(
        learned.data!.pages[0]!.parents.map((parent) => parent.title)
      ).toEqual(['Product', 'Billing'])
      expect(await prisma.projectSource.count({ where: { projectId } })).toBe(0)
      expect(
        (await retrieveDetail(organizationId, projectId, created.pageKey)).error
      ).toBeNull()
    })

    it('patches an affected section, preserving unrelated prose, and publishes a local commit', async () => {
      const created = await createLateFees()
      const before = (
        await retrieveDetail(organizationId, projectId, created.pageKey)
      ).data!
      const section = before.sections.find(
        (section) => section.key === 'conditions'
      )!
      const result = await applyDocsOperation(
        organizationId,
        projectId,
        docsApplyPatchInputSchema.parse({
          operation: 'patch',
          pageRef: created.pageKey,
          draftedBy: { kind: 'execution', id: 'change' },
          sections: [
            {
              key: section.key,
              sectionId: section.id,
              expectedVersion: section.version,
              title: section.title,
              order: section.order,
              owner: 'authored',
              bodyMarkdown:
                'Invoices become eligible after the configured seven-day grace period.',
              provenance: section.provenance,
            },
          ],
        })
      )
      expect(result.error).toBeNull()
      if (!result.data || result.data.operation !== 'patch')
        throw new Error('Expected section patch')
      expect(
        (
          await publishDraft(
            organizationId,
            projectId,
            result.data.revisionId,
            {
              mergeRevision: null,
              publicationBoundary: 'local-commit',
              publicationRevision: 'a'.repeat(40),
              source: (
                await observeProjectSource(organizationId, projectId, {
                  key: 'clean-local',
                  kind: 'git',
                  rootPath: '',
                  vcs: {
                    provider: null,
                    remoteUrl: null,
                    branch: 'main',
                    revision: 'a'.repeat(40),
                  },
                  worktree: { clean: true, scope: null },
                  packageIdentity: null,
                  manifests: [],
                  trust: 'client-observed',
                  observedAt: Number(now),
                })
              ).data!,
            }
          )
        ).error
      ).toBeNull()
      const after = (
        await retrieveDetail(organizationId, projectId, created.pageKey)
      ).data!
      expect(
        after.sections
          .filter((section) => section.key !== 'conditions')
          .map((section) => [
            section.key,
            section.bodyMarkdown,
            section.version,
          ])
      ).toEqual(
        before.sections
          .filter((section) => section.key !== 'conditions')
          .map((section) => [
            section.key,
            section.bodyMarkdown,
            section.version,
          ])
      )
    })

    it('collects, annotates and retains removed errors, without recreating unchanged references', async () => {
      const source = await observeProjectSource(organizationId, projectId, {
        key: 'local',
        kind: 'workspace',
        rootPath: '',
        vcs: null,
        packageIdentity: null,
        manifests: [],
        trust: 'client-observed',
        observedAt: Number(now),
      })
      expect(source.error).toBeNull()
      const makeSnapshot = (removed = false) => {
        const payload = {
          errors: removed
            ? []
            : [
                {
                  code: 'billing/late-fee-not-applicable',
                  domain: 'billing',
                  message: 'Not applicable',
                  status: 409,
                  retryable: false,
                  owner: 'billing',
                  state: 'active',
                },
              ],
        }
        return docsCollectorSnapshotSchema.parse({
          collectorKey: '876-error-registry',
          collectorVersion: '1',
          sourceId: source.data!.id,
          sourcePath: 'src/errors.ts',
          observedRevision: null,
          trust: 'client-observed',
          collectedAt: Number(now) + (removed ? 1 : 0),
          payload,
          fingerprint: fingerprintJsonContract('collector-snapshot', payload)
            .fingerprint,
        })
      }
      const first = await collectReference(organizationId, projectId, {
        snapshot: makeSnapshot(),
      })
      expect(first.error).toBeNull()
      expect(first.data?.refreshed).toBe(true)
      const count = await prisma.docsRevision.count({ where: { projectId } })
      expect(
        (
          await collectReference(organizationId, projectId, {
            snapshot: makeSnapshot(),
          })
        ).data?.refreshed
      ).toBe(false)
      expect(await prisma.docsRevision.count({ where: { projectId } })).toBe(
        count
      )
      expect(
        (
          await annotateError(
            organizationId,
            projectId,
            'billing/late-fee-not-applicable',
            {
              meaning: 'Invoice is ineligible.',
              trigger: 'The invoice has no eligible overdue balance.',
              recovery: 'Inspect invoice status and customer exemption.',
              notes: '',
            }
          )
        ).error
      ).toBeNull()
      const annotatedCount = await prisma.docsRevision.count({
        where: { projectId },
      })
      expect(
        (
          await annotateError(
            organizationId,
            projectId,
            'billing/late-fee-not-applicable',
            { meaning: 'Invoice is ineligible.' }
          )
        ).error
      ).toBeNull()
      expect(await prisma.docsRevision.count({ where: { projectId } })).toBe(
        annotatedCount
      )
      expect(
        (
          await annotateError(
            organizationId,
            projectId,
            'billing/late-fee-not-applicable',
            { recovery: 'Review customer exemption first.' }
          )
        ).error?.code
      ).toBe('projects/docs-section-conflict')
      expect(
        (
          await annotateError(
            organizationId,
            projectId,
            'billing/late-fee-not-applicable',
            { recovery: 'Review customer exemption first.', expectedVersion: 1 }
          )
        ).error
      ).toBeNull()
      expect(
        (
          await collectReference(organizationId, projectId, {
            snapshot: makeSnapshot(true),
          })
        ).error
      ).toBeNull()
      const page = (
        await retrieveDetail(organizationId, projectId, 'api/errors')
      ).data!
      expect(page.sections[0]?.generated?.snapshot).toMatchObject({
        errors: [
          {
            code: 'billing/late-fee-not-applicable',
            state: 'removed',
            annotation: { meaning: 'Invoice is ineligible.' },
          },
        ],
      })
      const foreign = await collectReference(organizationId, projectId, {
        snapshot: { ...makeSnapshot(), sourceId: 'other-project-source' },
      })
      expect(foreign.error?.code).toBe('projects/invalid-request')
    })

    it('keeps concurrent learning drafts separate and rejects a stale publication', async () => {
      const created = await createLateFees()
      const before = (
        await retrieveDetail(organizationId, projectId, created.pageKey)
      ).data!
      const section = before.sections.find(
        (section) => section.key === 'calculation'
      )!
      const patch = (bodyMarkdown: string) =>
        docsApplyPatchInputSchema.parse({
          operation: 'patch',
          pageRef: created.pageKey,
          draftedBy: { kind: 'execution', id: 'learning-concurrently' },
          sections: [
            {
              key: section.key,
              sectionId: section.id,
              title: section.title,
              order: section.order,
              owner: 'authored',
              expectedVersion: section.version,
              bodyMarkdown,
              provenance: section.provenance,
            },
          ],
        })
      const first = await applyDocsOperation(
        organizationId,
        projectId,
        patch('The first verified calculation explanation remains intact.')
      )
      const second = await applyDocsOperation(
        organizationId,
        projectId,
        patch(
          'A concurrent calculation explanation must not overwrite accepted prose.'
        )
      )
      if (
        first.data?.operation !== 'patch' ||
        second.data?.operation !== 'patch'
      )
        throw new Error('Expected independent drafts')
      expect(first.data.revisionId).not.toBe(second.data.revisionId)
      expect(
        (
          await publishDraft(organizationId, projectId, first.data.revisionId, {
            mergeRevision: null,
            publicationBoundary: 'workspace-observation',
            publicationRevision: null,
          })
        ).error
      ).toBeNull()
      expect(
        (
          await publishDraft(
            organizationId,
            projectId,
            second.data.revisionId,
            {
              mergeRevision: null,
              publicationBoundary: 'workspace-observation',
              publicationRevision: null,
            }
          )
        ).error?.code
      ).toBe('projects/docs-draft-conflict')
      expect(
        (
          await retrieveDetail(organizationId, projectId, created.pageKey)
        ).data!.sections.find((section) => section.key === 'calculation')!
          .bodyMarkdown
      ).toBe('The first verified calculation explanation remains intact.')
    })

    it('publishes an explicitly prepared Run draft even when the final checkpoint has no further changes', async () => {
      const created = await createLateFees(),
        runId = await completedRun()
      const before = (
        await retrieveDetail(organizationId, projectId, created.pageKey)
      ).data!
      const section = before.sections.find(
        (section) => section.key === 'calculation'
      )!
      const applied = await applyDocsOperation(
        organizationId,
        projectId,
        docsApplyPatchInputSchema.parse({
          operation: 'patch',
          runId,
          pageRef: created.pageKey,
          draftedBy: { kind: 'execution', id: 'learning' },
          sections: [
            {
              key: section.key,
              sectionId: section.id,
              title: section.title,
              order: section.order,
              owner: 'authored',
              expectedVersion: section.version,
              bodyMarkdown:
                'The observed calculation rounds half up to the currency precision.',
              provenance: section.provenance,
            },
          ],
        })
      )
      expect(applied.error).toBeNull()
      await recordDocsCheckpoint(organizationId, projectId, {
        runId,
        checkpoint: 'completion',
        changes: [],
        paths: [],
        topics: [],
        intent: 'implementation',
        implemented: true,
      })
      expect(
        (await finalizeRunDocs(organizationId, projectId, runId))?.status
      ).toBe('updated')
      expect(
        (
          await retrieveDetail(organizationId, projectId, created.pageKey)
        ).data!.sections.find((item) => item.key === 'calculation')!
          .bodyMarkdown
      ).toContain('currency precision')
    })

    it('marks changed code-derived sections possibly stale without altering their provenance', async () => {
      const created = await createLateFees()
      const before = (
        await retrieveDetail(organizationId, projectId, created.pageKey)
      ).data!
      const runId = await completedRun()
      await recordDocsCheckpoint(organizationId, projectId, {
        runId,
        checkpoint: 'segment',
        changes: ['business-rule'],
        paths: [
          'apps/billing-api/src/modules/documents/repositories/invoice-preferences/late-fee.ts',
        ],
        topics: ['Late Fees'],
        intent: 'implementation',
        implemented: true,
      })
      const after = (
        await retrieveDetail(organizationId, projectId, created.pageKey)
      ).data!
      expect(after.sections.every((section) => section.possiblyStale)).toBe(
        true
      )
      expect(after.sections.map((section) => section.provenance)).toEqual(
        before.sections.map((section) => section.provenance)
      )
    })

    it('publishes at Run completion when a PR URL has no provider verification', async () => {
      const created = await createLateFees(),
        runId = await completedRun()
      const before = (
        await retrieveDetail(organizationId, projectId, created.pageKey)
      ).data!
      const section = before.sections.find(
        (section) => section.key === 'calculation'
      )!
      const applied = await applyDocsOperation(
        organizationId,
        projectId,
        docsApplyPatchInputSchema.parse({
          operation: 'patch',
          runId,
          pageRef: created.pageKey,
          pullRequestUrl: 'https://github.com/example/billing/pull/1',
          draftedBy: { kind: 'execution', id: 'local-work' },
          sections: [
            {
              key: section.key,
              sectionId: section.id,
              title: section.title,
              order: section.order,
              owner: 'authored',
              expectedVersion: section.version,
              bodyMarkdown:
                'The locally verified calculation explanation can publish without a provider connection.',
              provenance: section.provenance,
            },
          ],
        })
      )
      expect(applied.error).toBeNull()
      await recordDocsCheckpoint(organizationId, projectId, {
        runId,
        checkpoint: 'completion',
        changes: ['business-rule'],
        paths: [],
        topics: ['Late Fees'],
        intent: 'implementation',
        implemented: true,
      })
      await finalizeRunDocs(organizationId, projectId, runId)
      const after = (
        await retrieveDetail(organizationId, projectId, created.pageKey)
      ).data!
      expect(after.publication).toMatchObject({
        boundary: 'run-completion',
        revision: null,
      })
      expect(
        after.sections.find((section) => section.key === 'calculation')!
          .bodyMarkdown
      ).toContain('locally verified calculation')
      const state = await prisma.docsReflexState.findFirstOrThrow({
        where: { runId },
      })
      expect(state.status).toBe('updated')
      await finalizeRunDocs(organizationId, projectId, runId)
      expect(
        (await prisma.docsReflexState.findFirstOrThrow({ where: { runId } }))
          .metrics
      ).toEqual(state.metrics)
    })
  }
)
