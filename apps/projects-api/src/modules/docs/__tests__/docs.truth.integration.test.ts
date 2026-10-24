import { createIssueFixture } from '../../../test/issue-fixture.js'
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
import {
  docsApplyPatchInputSchema,
  docsCollectorSnapshotSchema,
  errorAnnotationInputSchema,
  projectSourceObservationSchema,
} from '@876/projects/contracts'
import { fingerprintJsonContract } from '@876/projects/fingerprints'
import { prisma, disconnectDb } from '../../../db/index.js'
import { generateId } from '../../../platform/ids.js'
import { getError } from '../../../http/errors.js'
import { applyDocsOperation } from '../docs.apply.js'
import { publishDraft } from '../docs.revisions.js'
import { prepareArea, publishArea } from '../docs.area-publication.js'
import { observeProjectSource } from '../../software/software.sources.js'
import { retrieveDetail } from '../docs.reads.js'
import { collectReference, annotateError } from '../docs.collectors.js'
import * as generators from '../docs.generators.js'
import { recordDocsCheckpoint, finalizeRunDocs } from '../docs.reflex.js'

describe.runIf(process.env.PROJECTS_DOCS_DB_TESTS === '1')(
  'publication truth and atomic learning',
  () => {
    let tenantId: string, projectId: string, org: string
    let extraTenants: string[]
    const now = () => Math.floor(Date.now() / 1000)
    beforeEach(async () => {
      tenantId = generateId('tenant')
      projectId = generateId('project')
      org = randomUUID()
      extraTenants = []
      await prisma.tenant.create({
        data: {
          id: tenantId,
          organizationId: org,
          createdAt: BigInt(now()),
          updatedAt: BigInt(now()),
        },
      })
      await prisma.project.create({
        data: {
          id: projectId,
          tenantId,
          key: 'TRUTH',
          slug: org,
          name: 'Truth fixture',
          createdAt: BigInt(now()),
          updatedAt: BigInt(now()),
        },
      })
    })
    afterEach(async () => {
      vi.restoreAllMocks()
      await prisma.tenant.deleteMany({
        where: { id: { in: [tenantId, ...extraTenants] } },
      })
    })
    afterAll(disconnectDb)
    const patch = (key: string) =>
      docsApplyPatchInputSchema.parse({
        operation: 'patch',
        createPage: {
          key,
          title: `Learning ${key}`,
          summary: 'Evidence-supported software behavior.',
          mode: 'explanation',
          audience: 'developer',
        },
        draftedBy: { kind: 'execution', id: 'investigator' },
        sections: [
          {
            key: 'purpose',
            title: 'Purpose',
            owner: 'authored',
            order: 0,
            bodyMarkdown:
              'The application applies the configured rule to eligible invoices and preserves the resulting assessment.',
            provenance: {
              origin: 'code-derived',
              trust: 'agent-attested',
              sources: [{ path: 'src/rules.ts', revision: 'a'.repeat(40) }],
              verifiedAt: now(),
            },
          },
        ],
      })
    async function draft(key = 'guides/rules', runId?: string) {
      const result = await applyDocsOperation(org, projectId, {
        ...patch(key),
        runId: runId ?? null,
      })
      if (result.data?.operation !== 'patch')
        throw new Error(JSON.stringify(result.error))
      return result.data
    }
    async function source(
      clean = true,
      revision: string | null = 'a'.repeat(40)
    ) {
      const observation = projectSourceObservationSchema.parse({
        key: 'workspace',
        kind: revision ? 'git' : 'workspace',
        rootPath: '',
        vcs: revision
          ? { provider: null, remoteUrl: null, branch: 'main', revision }
          : null,
        worktree: { clean, scope: null },
        packageIdentity: null,
        manifests: [],
        trust: 'client-observed',
        observedAt: now(),
      })
      const result = await observeProjectSource(org, projectId, observation)
      if (!result.data) throw new Error('Source fixture failed')
      return result.data
    }
    async function run(result = 'completed') {
      const issueId = generateId('issue'),
        runId = generateId('run')
      await createIssueFixture({
        data: {
          id: issueId,
          tenantId,
          projectId,
          number: 1,
          identifier: 'TRUTH-1',
          title: 'Document rule',
          createdAt: BigInt(now()),
          updatedAt: BigInt(now()),
        },
      })
      await prisma.run.create({
        data: {
          id: runId,
          tenantId,
          projectId,
          issueId,
          number: 1,
          title: 'Document rule',
          targets: [],
          result,
          completedAt: result === 'completed' ? BigInt(now()) : null,
          createdAt: BigInt(now()),
          updatedAt: BigInt(now()),
        },
      })
      return runId
    }
    async function session(clean = true) {
      const observed = await source(clean)
      const result = await prepareArea(org, projectId, {
        sourceId: observed.id,
        source: observed,
        topic: 'Invoice rules',
        scopeHints: ['src/rules.ts'],
        orientation: false,
      })
      if (!result.data) throw new Error(JSON.stringify(result.error))
      return { observed, session: result.data.session }
    }
    async function errorSnapshot(
      codes = ['billing/invoice-paid'],
      collectedAt = now()
    ) {
      const observed = await source(false)
      const payload = {
        errors: codes.map((code) => ({
          code,
          domain: 'billing',
          message: 'Invoice is already paid.',
          status: 409,
          retryable: false,
          owner: 'Billing',
          state: 'active',
        })),
      }
      return docsCollectorSnapshotSchema.parse({
        collectorKey: '876-error-registry',
        collectorVersion: '1',
        sourceId: observed.id,
        sourcePath: 'errors.ts',
        observedRevision: observed.vcs?.revision ?? null,
        trust: 'client-observed',
        collectedAt,
        fingerprint: fingerprintJsonContract('collector-snapshot', payload)
          .fingerprint,
        payload,
      })
    }

    it('rejects Run-completion without a Run and provider publication without a merge revision', async () => {
      const created = await draft()
      for (const boundary of ['run-completion', 'provider-merge'] as const)
        expect(
          (
            await publishDraft(org, projectId, created.revisionId, {
              mergeRevision: null,
              publicationBoundary: boundary,
            })
          ).error?.code
        ).toBe('projects/invalid-request')
      expect(await prisma.docsPublication.count({ where: { projectId } })).toBe(
        0
      )
    })
    it('rejects an unfinished Run and accepts its actual completion', async () => {
      const runId = await run('partial'),
        created = await draft('guides/run', runId)
      expect(
        (
          await publishDraft(org, projectId, created.revisionId, {
            mergeRevision: null,
            publicationBoundary: 'run-completion',
          })
        ).error
      ).not.toBeNull()
      await prisma.run.update({
        where: { id: runId },
        data: { result: 'completed', completedAt: BigInt(now()) },
      })
      const published = await publishDraft(org, projectId, created.revisionId, {
        mergeRevision: null,
        publicationBoundary: 'run-completion',
      })
      expect(published.data?.publicationEvidence).toMatchObject({
        boundary: 'run-completion',
        runId,
      })
    })
    it.each([false, true])(
      'publishes observed workspace state without pretending it is a Run (Git=%s)',
      async (git) => {
        const observed = await source(false, git ? 'a'.repeat(40) : null),
          created = await draft()
        expect(
          (
            await publishDraft(org, projectId, created.revisionId, {
              mergeRevision: null,
              publicationBoundary: 'workspace-observation',
              source: observed,
            })
          ).data?.publicationBoundary
        ).toBe('workspace-observation')
      }
    )
    it('requires a matching clean observation and preserves immutable evidence after source changes', async () => {
      const observed = await source(false),
        created = await draft()
      expect(
        (
          await publishDraft(org, projectId, created.revisionId, {
            mergeRevision: null,
            publicationBoundary: 'local-commit',
            publicationRevision: observed.vcs!.revision,
            source: observed,
          })
        ).error
      ).not.toBeNull()
      const clean = await source(true)
      expect(
        (
          await publishDraft(org, projectId, created.revisionId, {
            mergeRevision: null,
            publicationBoundary: 'local-commit',
            publicationRevision: 'b'.repeat(40),
            source: clean,
          })
        ).error
      ).not.toBeNull()
      const published = await publishDraft(org, projectId, created.revisionId, {
        mergeRevision: null,
        publicationBoundary: 'local-commit',
        publicationRevision: clean.vcs!.revision,
        source: clean,
      })
      expect(published.data?.publicationEvidence).toMatchObject({
        sourceKey: clean.key,
        vcs: { revision: clean.vcs!.revision },
        worktree: { clean: true },
      })
      await source(false, 'b'.repeat(40))
      expect(
        (
          await prisma.docsRevision.findUniqueOrThrow({
            where: { id: created.revisionId },
          })
        ).publicationEvidence
      ).toEqual(published.data!.publicationEvidence)
    })
    it('serializes two publishers into one publication and returns compatible replay success', async () => {
      const created = await draft()
      const results = await Promise.all(
        [1, 2].map(() =>
          publishDraft(org, projectId, created.revisionId, {
            mergeRevision: null,
            publicationBoundary: 'workspace-observation',
          })
        )
      )
      expect(results.every((result) => !result.error)).toBe(true)
      expect(
        await prisma.docsPublication.count({
          where: { revisionId: created.revisionId },
        })
      ).toBe(1)
    })
    it('rolls back the whole batch if the second page conflicts or the last provenance is invalid', async () => {
      const prepared = await session()
      for (const patches of [
        [
          patch('guides/first'),
          {
            ...patch('guides/missing'),
            createPage: undefined,
            pageRef: 'missing',
          },
        ],
        [
          patch('guides/first'),
          {
            ...patch('guides/last'),
            sections: [
              { ...patch('guides/last').sections[0]!, provenance: null },
            ],
          },
        ],
      ]) {
        const result = await publishArea(org, projectId, {
          areaSessionId: prepared.session.id,
          batchId: randomUUID(),
          source: prepared.observed,
          patches,
        })
        expect(result.error).not.toBeNull()
        expect(await prisma.docsPage.count({ where: { projectId } })).toBe(0)
        expect(await prisma.docsRevision.count({ where: { projectId } })).toBe(
          0
        )
        expect(
          await prisma.docsPublicationBatch.count({ where: { projectId } })
        ).toBe(0)
      }
    })
    it('rejects duplicate target keys before writing', async () => {
      const prepared = await session()
      expect(
        (
          await publishArea(org, projectId, {
            areaSessionId: prepared.session.id,
            batchId: 'duplicate',
            source: prepared.observed,
            patches: [patch('guides/same'), patch('guides/same')],
          })
        ).error
      ).not.toBeNull()
      expect(await prisma.docsPage.count({ where: { projectId } })).toBe(0)
    })
    it('replays concurrent identical batches and rejects changed content under the same batch ID', async () => {
      const prepared = await session(),
        request = {
          areaSessionId: prepared.session.id,
          batchId: 'same-batch',
          source: prepared.observed,
          patches: [patch('guides/first'), patch('guides/second')],
        }
      const [first, second] = await Promise.all([
        publishArea(org, projectId, request),
        publishArea(org, projectId, request),
      ])
      expect(first.error).toBeNull()
      expect(second.data).toEqual(first.data)
      expect(await prisma.docsPublication.count({ where: { projectId } })).toBe(
        2
      )
      expect(
        (
          await publishArea(org, projectId, {
            ...request,
            patches: [patch('guides/different')],
          })
        ).error
      ).not.toBeNull()
    })
    it('downgrades a changed workspace while retaining the examined revision and completion observation', async () => {
      const prepared = await session(),
        changed = {
          ...prepared.observed,
          vcs: { ...prepared.observed.vcs!, revision: 'b'.repeat(40) },
        }
      const result = await publishArea(org, projectId, {
        areaSessionId: prepared.session.id,
        batchId: 'changed',
        source: changed,
        patches: [patch('guides/changed')],
      })
      expect(result.data).toMatchObject({
        boundary: 'workspace-observation',
        evidence: {
          vcs: { revision: 'a'.repeat(40) },
          completionSource: { vcs: { revision: 'b'.repeat(40) } },
          sourceStateChanged: true,
        },
      })
      expect(
        (await retrieveDetail(org, projectId, 'guides/changed')).data!
          .sections[0]!.provenance?.sources[0]?.revision
      ).toBe('a'.repeat(40))
    })
    it('requires authored origin evidence and never accepts caller-controlled trust', async () => {
      expect(
        errorAnnotationInputSchema.safeParse({
          annotation: { meaning: 'Reason' },
          evidence: { origin: 'code-derived' },
        }).success
      ).toBe(false)
      expect(
        errorAnnotationInputSchema.safeParse({
          annotation: { meaning: 'Reason' },
          evidence: { origin: 'user-stated' },
        }).success
      ).toBe(false)
      expect(
        errorAnnotationInputSchema.safeParse({
          annotation: { meaning: 'Reason' },
          evidence: { origin: 'agent-inferred', trust: 'provider-verified' },
        }).success
      ).toBe(false)
      const snapshot = await errorSnapshot()
      await collectReference(org, projectId, { snapshot })
      const user = await annotateError(org, projectId, 'billing/invoice-paid', {
        annotation: {
          meaning:
            'The user explains that settled invoices cannot be assessed.',
        },
        evidence: {
          origin: 'user-stated',
          decision: 'Settled invoices cannot receive additional fees.',
        },
      })
      expect(user.data?.annotation.provenance).toMatchObject({
        origin: 'user-stated',
        trust: 'agent-attested',
      })
      const code = await annotateError(org, projectId, 'billing/invoice-paid', {
        annotation: {
          recovery: 'Inspect the invoice settlement state.',
          expectedVersion: 1,
        },
        evidence: {
          origin: 'code-derived',
          sources: [
            {
              sourceId: snapshot.sourceId,
              path: 'src/rules.ts',
              revision: snapshot.observedRevision,
            },
          ],
        },
      })
      expect(code.error).toBeNull()
    })
    it('allows identical stale-version semantic retries but rejects different content', async () => {
      await collectReference(org, projectId, {
        snapshot: await errorSnapshot(),
      })
      const input = {
        annotation: { meaning: 'Invoice is settled.', expectedVersion: 0 },
        evidence: { origin: 'agent-inferred' as const },
      }
      const first = await annotateError(
        org,
        projectId,
        'billing/invoice-paid',
        input
      )
      const retry = await annotateError(
        org,
        projectId,
        'billing/invoice-paid',
        input
      )
      expect(first.error).toBeNull()
      expect(retry.data?.status).toBe('unchanged')
      expect(retry.data?.annotation.version).toBe(1)
      expect(
        (
          await annotateError(org, projectId, 'billing/invoice-paid', {
            ...input,
            annotation: {
              ...input.annotation,
              meaning: 'Different explanation.',
            },
          })
        ).error?.code
      ).toBe('projects/docs-section-conflict')
    })
    it('reports a committed annotation distinctly from a failed generated refresh', async () => {
      await collectReference(org, projectId, {
        snapshot: await errorSnapshot(),
      })
      vi.spyOn(generators, 'refreshGeneratedSections').mockResolvedValueOnce({
        data: null,
        error: getError('projects/internal-error'),
      })
      const result = await annotateError(
        org,
        projectId,
        'billing/invoice-paid',
        {
          annotation: { meaning: 'The invoice has already been settled.' },
          evidence: { origin: 'agent-inferred' },
        }
      )
      expect(result.data).toMatchObject({
        status: 'needs-attention',
        reference: 'refresh-failed',
        retryable: true,
        annotation: { version: 1 },
      })
      expect(
        await prisma.docsErrorAnnotation.count({ where: { projectId } })
      ).toBe(1)
    })
    it('re-reads annotations under the catalog lock so concurrent updates converge', async () => {
      await collectReference(org, projectId, {
        snapshot: await errorSnapshot([
          'billing/invoice-paid',
          'billing/invoice-void',
        ]),
      })
      const results = await Promise.all(
        ['billing/invoice-paid', 'billing/invoice-void'].map((code) =>
          annotateError(org, projectId, code, {
            annotation: { meaning: `Meaning for ${code}` },
            evidence: { origin: 'agent-inferred' },
          })
        )
      )
      expect(results.every((result) => !result.error)).toBe(true)
      const catalog = (await retrieveDetail(org, projectId, 'api/errors')).data!
        .sections[0]!.generated!.snapshot as {
        errors: Array<{ annotation?: { meaning: string } }>
      }
      expect(catalog.errors.every((entry) => entry.annotation?.meaning)).toBe(
        true
      )
      expect(
        (await retrieveDetail(org, projectId, 'api')).data?.publication
      ).toMatchObject({ boundary: null, revision: null, evidence: null })
    })
    it('rejects older collector state after a newer canonical observation', async () => {
      const snapshot = await errorSnapshot(['billing/new-error'], now() + 2)
      expect(
        (await collectReference(org, projectId, { snapshot })).error
      ).toBeNull()
      const older = await errorSnapshot(['billing/old-error'], now())
      expect(
        (await collectReference(org, projectId, { snapshot: older })).error
      ).not.toBeNull()
      expect(
        (
          await prisma.docsCollectorSnapshot.findFirstOrThrow({
            where: { projectId },
          })
        ).fingerprint
      ).toBe(snapshot.fingerprint)
    })
    it('does not reactivate completed Docs work when its checkpoint is replayed', async () => {
      const runId = await run(),
        checkpoint = {
          runId,
          checkpoint: 'completion' as const,
          changes: ['endpoint' as const],
          topics: [],
          paths: [],
          intent: 'implementation' as const,
          implemented: true,
        }
      await recordDocsCheckpoint(org, projectId, checkpoint)
      await prisma.docsReflexState.updateMany({
        where: { runId },
        data: { dirty: false, status: 'updated' },
      })
      expect(
        (await recordDocsCheckpoint(org, projectId, checkpoint)).data
      ).toMatchObject({ dirty: false, status: 'updated' })
      expect((await finalizeRunDocs(org, projectId, runId))?.status).toBe(
        'updated'
      )
      expect(
        (await prisma.docsReflexState.findFirstOrThrow({ where: { runId } }))
          .checkpointKeys
      ).toHaveLength(1)
    })
    it('rejects annotation evidence from another Project or tenant', async () => {
      await collectReference(org, projectId, {
        snapshot: await errorSnapshot(),
      })
      const otherTenant = generateId('tenant'),
        otherProject = generateId('project')
      extraTenants.push(otherTenant)
      await prisma.tenant.create({
        data: {
          id: otherTenant,
          organizationId: randomUUID(),
          createdAt: BigInt(now()),
          updatedAt: BigInt(now()),
        },
      })
      await prisma.project.create({
        data: {
          id: otherProject,
          tenantId: otherTenant,
          key: 'OTHER',
          slug: randomUUID(),
          name: 'Other',
          createdAt: BigInt(now()),
          updatedAt: BigInt(now()),
        },
      })
      const foreignSource = await prisma.projectSource.create({
        data: {
          id: generateId('projectSource'),
          tenantId: otherTenant,
          projectId: otherProject,
          key: 'foreign',
          kind: 'workspace',
          observation: {},
          lastObservedAt: BigInt(now()),
        },
      })
      const siblingProject = await prisma.project.create({
        data: {
          id: generateId('project'),
          tenantId,
          key: 'SIBLING',
          slug: randomUUID(),
          name: 'Sibling Project',
          createdAt: BigInt(now()),
          updatedAt: BigInt(now()),
        },
      })
      const siblingSource = await prisma.projectSource.create({
        data: {
          id: generateId('projectSource'),
          tenantId,
          projectId: siblingProject.id,
          key: 'sibling',
          kind: 'workspace',
          observation: {},
          lastObservedAt: BigInt(now()),
        },
      })
      for (const sourceId of [
        foreignSource.id,
        siblingSource.id,
        'missing-source',
      ])
        expect(
          (
            await annotateError(org, projectId, 'billing/invoice-paid', {
              annotation: { meaning: 'Explanation' },
              evidence: {
                origin: 'code-derived',
                sources: [
                  { sourceId, path: 'src/rules.ts', revision: 'a'.repeat(40) },
                ],
              },
            })
          ).error
        ).not.toBeNull()
      expect(
        await prisma.docsErrorAnnotation.count({ where: { projectId } })
      ).toBe(0)
    })
    it('database constraints reject a Run label without a Run and commit labels without revisions', async () => {
      const created = await draft()
      for (const data of [
        { publicationBoundary: 'run-completion' },
        { publicationBoundary: 'local-commit' },
        { publicationBoundary: 'provider-merge' },
      ])
        await expect(
          prisma.docsRevision.update({
            where: { id: created.revisionId },
            data,
          })
        ).rejects.toThrow()
      expect(
        (
          await prisma.docsRevision.findUniqueOrThrow({
            where: { id: created.revisionId },
          })
        ).state
      ).toBe('draft')
    })
    it('rejects a checkpoint commit assertion which lacks its matching clean observation', async () => {
      const runId = await run()
      const checkpoint = {
        runId,
        checkpoint: 'completion' as const,
        changes: [],
        topics: [],
        paths: [],
        intent: 'implementation' as const,
        implemented: true,
        acceptedLocalCommit: 'a'.repeat(40),
      }
      expect(
        (await recordDocsCheckpoint(org, projectId, checkpoint)).error
      ).not.toBeNull()
      expect(
        (
          await recordDocsCheckpoint(org, projectId, {
            ...checkpoint,
            source: projectSourceObservationSchema
              .strip()
              .parse(await source(false)),
          })
        ).error
      ).not.toBeNull()
      expect(
        (
          await recordDocsCheckpoint(org, projectId, {
            ...checkpoint,
            source: projectSourceObservationSchema
              .strip()
              .parse(await source(true)),
          })
        ).error
      ).toBeNull()
    })
  }
)
