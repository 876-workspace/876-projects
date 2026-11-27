import { createIssueFixture } from '../../../test/issue-fixture.js'
import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { prisma, disconnectDb } from '../../../db/index.js'
import * as repository from '../ai-catalog.repository.js'
import {
  listObservations,
  queryModels,
  listHarnessModels,
  reconcileObservation,
} from '../ai-catalog.service.js'
import { reconcileExactObservations } from '../ai-catalog.reconciliation.js'
import { getAiUsage } from '../../reports/reports.service.js'
import { resolveCatalogModel } from '../ai-catalog.resolver.js'
import * as executions from '../../delivery/delivery.execution-service.js'
import * as runs from '../../delivery/delivery.service.js'
import { recordClientUsage } from '../../delivery/delivery.usage.js'
import * as sessions from '../../harness-sessions/index.js'
import { executionSchema } from '@876/projects/contracts'
import { generateId } from '../../../platform/ids.js'
import { syncBootstrapAiCatalog } from '../ai-catalog.seed.js'
import { validateSeedCatalog } from '@876/projects/ai-catalog/seed'

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'catalogue tenant and concurrency integrity',
  () => {
    const stamp = 1791676800n
    let tenantA: string, tenantB: string, orgA: string, orgB: string
    let providerKey: string, modelA: string, modelB: string, harnessKey: string
    beforeEach(async () => {
      const suffix = randomUUID()
      tenantA = `tenant-a-${suffix}`
      tenantB = `tenant-b-${suffix}`
      orgA = `org-a-${suffix}`
      orgB = `org-b-${suffix}`
      providerKey = `provider-${suffix}`
      modelA = `model-a-${suffix}`
      modelB = `model-b-${suffix}`
      harnessKey = `harness-${suffix}`
      await prisma.tenant.createMany({
        data: [
          {
            id: tenantA,
            organizationId: orgA,
            createdAt: stamp,
            updatedAt: stamp,
          },
          {
            id: tenantB,
            organizationId: orgB,
            createdAt: stamp,
            updatedAt: stamp,
          },
        ],
      })
      await prisma.aiProvider.create({
        data: {
          id: providerKey,
          key: providerKey,
          name: 'Test',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await prisma.aiModel.createMany({
        data: [modelA, modelB].map((key) => ({
          id: key,
          key,
          name: key,
          providerKey,
          aliases: [],
          createdAt: stamp,
          updatedAt: stamp,
        })),
      })
      await prisma.aiHarness.create({
        data: {
          id: harnessKey,
          key: harnessKey,
          name: 'Test',
          capabilities: [],
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
    })
    afterEach(async () => {
      await prisma.tenant.deleteMany({
        where: { id: { in: [tenantA, tenantB] } },
      })
      await prisma.aiModelObservation.deleteMany({ where: { harnessKey } })
      await prisma.aiHarness.delete({ where: { key: harnessKey } })
      await prisma.aiProvider.delete({ where: { key: providerKey } })
    })
    afterAll(disconnectDb)

    function observation(tenantId: string | null) {
      return repository.upsertObservationRecord({
        id: randomUUID(),
        tenantId,
        rawModelIdentifier: 'private/CaseSensitive',
        normalizedIdentifier: 'private/CaseSensitive',
        harnessKey,
        routeKey: null,
        reportedProviderKey: null,
        firstSeenAt: stamp,
        lastSeenAt: stamp,
        metadata: null,
        createdAt: stamp,
        updatedAt: stamp,
      })
    }
    function alias(
      tenantId: string | null,
      modelKey: string,
      scope = 'tenant',
      routeKey: string | null = null
    ) {
      return repository.upsertModelAliasRecord({
        id: randomUUID(),
        tenantId,
        modelKey,
        alias: 'prod-code',
        scope,
        harnessKey: scope === 'global' ? null : harnessKey,
        routeKey,
        sourceKey: null,
        createdAt: stamp,
        lastSeenAt: stamp,
      })
    }

    it('never resolves a harness binding from a different route', async () => {
      await prisma.aiHarnessModel.createMany({
        data: [
          {
            id: randomUUID(),
            harnessKey,
            modelKey: modelA,
            routeKey: 'route-a',
            routeIdentity: 'route-a',
            rawModelIdentifier: 'prod',
            optionDescriptors: [],
            createdAt: stamp,
            updatedAt: stamp,
          },
          {
            id: randomUUID(),
            harnessKey,
            modelKey: modelB,
            routeKey: 'route-b',
            routeIdentity: 'route-b',
            rawModelIdentifier: 'prod',
            optionDescriptors: [],
            createdAt: stamp,
            updatedAt: stamp,
          },
        ],
      })
      expect(
        (
          await resolveCatalogModel({
            tenantId: tenantA,
            harnessKey,
            routeKey: 'route-a',
            rawModelIdentifier: 'prod',
          })
        ).canonicalModelKey
      ).toBe(modelA)
      expect(
        (
          await resolveCatalogModel({
            tenantId: tenantA,
            harnessKey,
            routeKey: 'route-b',
            rawModelIdentifier: 'prod',
          })
        ).canonicalModelKey
      ).toBe(modelB)
      expect(
        (
          await resolveCatalogModel({
            tenantId: tenantA,
            harnessKey,
            routeKey: 'route-c',
            rawModelIdentifier: 'prod',
          })
        ).canonicalModelKey
      ).toBeNull()
      expect(
        (
          await resolveCatalogModel({
            tenantId: tenantA,
            harnessKey,
            rawModelIdentifier: 'prod',
          })
        ).canonicalModelKey
      ).toBeNull()
    })

    it('isolates identical unknown model IDs by serving provider under concurrent writes', async () => {
      const data = {
        tenantId: tenantA,
        rawModelIdentifier: 'prod',
        normalizedIdentifier: 'prod',
        harnessKey,
        routeKey: null,
        firstSeenAt: stamp,
        lastSeenAt: stamp,
        metadata: null,
        createdAt: stamp,
        updatedAt: stamp,
      }
      const [a, b, again] = await Promise.all([
        repository.upsertObservationRecord({
          ...data,
          id: randomUUID(),
          reportedProviderKey: 'acme',
        }),
        repository.upsertObservationRecord({
          ...data,
          id: randomUUID(),
          reportedProviderKey: 'other',
        }),
        repository.upsertObservationRecord({
          ...data,
          id: randomUUID(),
          reportedProviderKey: 'acme',
        }),
      ])
      expect(a.id).toBe(again.id)
      expect(a.id).not.toBe(b.id)
      await repository.reconcileObservation({
        tenantId: tenantA,
        id: a.id,
        action: 'resolve',
        modelKey: modelA,
        now: stamp,
      })
      expect(
        (
          await resolveCatalogModel({
            tenantId: tenantA,
            rawModelIdentifier: 'prod',
            harnessKey,
            reportedProviderKey: 'acme',
          })
        ).canonicalModelKey
      ).toBe(modelA)
      expect(
        (
          await resolveCatalogModel({
            tenantId: tenantA,
            rawModelIdentifier: 'prod',
            harnessKey,
            reportedProviderKey: 'other',
          })
        ).canonicalModelKey
      ).toBeNull()
      expect(
        (
          await resolveCatalogModel({
            tenantId: tenantA,
            rawModelIdentifier: 'prod',
            harnessKey,
          })
        ).canonicalModelKey
      ).toBeNull()
    })

    it('exposes only server-resolved tenant observations, excluding global records', async () => {
      const [a] = await Promise.all([
        observation(tenantA),
        observation(tenantB),
        observation(null),
      ])
      const result = await listObservations(orgA, {})
      expect(result.error).toBeNull()
      expect(result.data?.items.map((row) => row.id)).toEqual([a.id])
      const other = await listObservations(orgB, {})
      expect(other.data?.items).toHaveLength(1)
      expect(other.data?.items[0]?.tenantId).toBe(tenantB)
      await prisma.aiModelObservation.update({
        where: { id: a.id },
        data: { resolutionStatus: 'pending' },
      })
      const review = await listObservations(orgA, { status: 'needs-review' })
      expect(review.data?.items.map((row) => row.id)).toEqual([a.id])
    })

    it('paginates 250 models, harness bindings and private observations without gaps', async () => {
      const records = Array.from(
        { length: 250 },
        (_, index) => `${providerKey}-${String(index).padStart(3, '0')}`
      )
      await prisma.aiModel.createMany({
        data: records.map((key) => ({
          id: key,
          key,
          name: key,
          providerKey,
          aliases: [],
          createdAt: stamp,
          updatedAt: stamp,
        })),
      })
      await prisma.aiHarnessModel.createMany({
        data: records.map((key) => ({
          id: key,
          harnessKey,
          modelKey: key,
          rawModelIdentifier: key,
          optionDescriptors: [],
          createdAt: stamp,
          updatedAt: stamp,
        })),
      })
      await prisma.aiModelObservation.createMany({
        data: records.map((key) => ({
          id: key,
          tenantId: tenantA,
          tenantIdentity: tenantA,
          harnessKey,
          harnessIdentity: harnessKey,
          rawModelIdentifier: key,
          normalizedIdentifier: key,
          firstSeenAt: stamp,
          lastSeenAt: stamp,
          createdAt: stamp,
          updatedAt: stamp,
        })),
      })
      const readers = [
        (starting_after?: string) =>
          queryModels(orgA, { q: providerKey, limit: 100, starting_after }),
        (starting_after?: string) =>
          listHarnessModels(orgA, {
            harness: harnessKey,
            limit: 100,
            starting_after,
          }),
        (starting_after?: string) =>
          listObservations(orgA, { limit: 100, starting_after }),
      ]
      for (const read of readers) {
        const seen: string[] = []
        let cursor: string | undefined
        for (const [size, hasMore] of [
          [100, true],
          [100, true],
          [50, false],
        ] as const) {
          const result = await read(cursor)
          expect(result.error).toBeNull()
          expect(result.data?.items).toHaveLength(size)
          expect(result.data?.hasMore).toBe(hasMore)
          seen.push(...(result.data?.items.map((row) => row.id) ?? []))
          cursor = result.data?.items.at(-1)?.id
        }
        expect(new Set(seen).size).toBe(250)
        expect([...seen].sort()).toEqual([...records].sort())
      }
    })

    it('counts 50 concurrent observations as one logical identity', async () => {
      const rows = await Promise.all(
        Array.from({ length: 50 }, () => observation(tenantA))
      )
      expect(new Set(rows.map((row) => row.id)).size).toBe(1)
      expect(
        await prisma.aiModelObservation.findMany({
          where: { tenantId: tenantA },
        })
      ).toMatchObject([{ occurrenceCount: 50 }])
    })

    it('creates one alias concurrently and resolves identical aliases independently per tenant', async () => {
      const rows = await Promise.all(
        Array.from({ length: 50 }, () => alias(tenantA, modelA))
      )
      expect(new Set(rows.map((row) => row.id)).size).toBe(1)
      await expect(alias(tenantA, modelB)).rejects.toThrow(
        'Conflicting catalogue alias target'
      )
      await alias(tenantB, modelB)
      for (const [tenantId, expected] of [
        [tenantA, modelA],
        [tenantB, modelB],
      ]) {
        expect(
          (
            await resolveCatalogModel({
              tenantId,
              rawModelIdentifier: 'prod-code',
              harnessKey,
              recordObservation: false,
            })
          ).canonicalModelKey
        ).toBe(expected)
      }
      expect(
        await repository.findAliasRecord('prod-code', { harnessKey })
      ).toBeNull()
    })

    it('rejects competing alias targets without replacing the winning identity', async () => {
      const results = await Promise.allSettled(
        Array.from({ length: 50 }, (_, index) =>
          alias(tenantA, index % 2 === 0 ? modelA : modelB)
        )
      )
      const rows = await prisma.aiModelAlias.findMany({
        where: { tenantId: tenantA },
      })
      expect(rows).toHaveLength(1)
      const accepted = results.flatMap((result) =>
        result.status === 'fulfilled' ? [result.value.modelKey] : []
      )
      expect(accepted).toHaveLength(25)
      expect(new Set(accepted)).toEqual(new Set([rows[0]!.modelKey]))
      expect(
        results.filter((result) => result.status === 'rejected')
      ).toHaveLength(25)
    })

    it('never falls back to an alias from an unrelated route', async () => {
      await alias(tenantA, modelA, 'tenant', 'private-route')
      await alias(null, modelB, 'global')
      expect(
        (
          await repository.findAliasRecord('prod-code', {
            tenantId: tenantA,
            harnessKey,
            routeKey: 'other-route',
          })
        )?.modelKey
      ).toBe(modelB)
    })

    it('atomically creates one harness binding without a route', async () => {
      const rows = await Promise.all(
        Array.from({ length: 50 }, () =>
          repository.upsertHarnessModelBinding({
            id: randomUUID(),
            harnessKey,
            modelKey: modelA,
            routeKey: null,
            rawModelIdentifier: 'prod-code',
            displayName: null,
            status: 'active',
            optionDescriptors: [],
            sourceKey: null,
            lastVerifiedAt: null,
            createdAt: stamp,
            updatedAt: stamp,
          })
        )
      )
      expect(new Set(rows.map((row) => row.id)).size).toBe(1)
    })

    it('cascades private records on tenant deletion', async () => {
      await observation(tenantA)
      await alias(tenantA, modelA)
      await prisma.tenant.delete({ where: { id: tenantA } })
      expect(
        await prisma.aiModelObservation.count({ where: { tenantId: tenantA } })
      ).toBe(0)
      expect(
        await prisma.aiModelAlias.count({ where: { tenantId: tenantA } })
      ).toBe(0)
    })

    it('persists all provider controls under concurrent seed invocations and preserves curated fields', async () => {
      const results = await Promise.all([
        syncBootstrapAiCatalog(),
        syncBootstrapAiCatalog(),
      ])
      expect(results.map((result) => result.error)).toEqual([null, null])
      const catalog = validateSeedCatalog()
      for (const model of catalog.models.filter(
        (model) => model.runtimeOptions.length > 0
      )) {
        const profiles = await prisma.aiProviderModel.findMany({
          where: {
            providerKey: model.providerKey,
            modelKey: model.key,
            routeKey: null,
          },
        })
        expect(profiles).toHaveLength(1)
        expect(profiles[0]?.optionDescriptors).toEqual(model.runtimeOptions)
      }
      const model = catalog.models.find(
        (model) =>
          model.runtimeOptions.length > 0 &&
          !catalog.harnessModels.some(
            (binding) => binding.modelKey === model.key
          )
      )
      if (!model) throw new Error('Expected a provider-native-only seed model')
      expect(
        await repository.findRuntimeProfiles(harnessKey, model.key, null)
      ).toEqual({ source: 'provider', descriptors: model.runtimeOptions })
      await prisma.aiOrganization.update({
        where: { key: 'openai' },
        data: { name: 'Curated OpenAI', sourceKey: 'manual' },
      })
      try {
        const rerun = await syncBootstrapAiCatalog()
        expect(rerun.error).toBeNull()
        expect(
          (await prisma.aiOrganization.findUnique({ where: { key: 'openai' } }))
            ?.name
        ).toBe('Curated OpenAI')
        expect(rerun.data?.organizationsUpdated).toBe(0)
        expect(rerun.data?.unchanged).toBeGreaterThan(0)
      } finally {
        await prisma.aiOrganization.update({
          where: { key: 'openai' },
          data: { name: 'OpenAI', sourceKey: 'seed' },
        })
      }
    })

    it('rolls back failed catalogue stages', async () => {
      const key = randomUUID()
      await expect(
        repository.withCatalogTransaction(async () => {
          await repository.upsertOrganizationByKey({
            id: key,
            key,
            name: 'Rollback',
            legalName: null,
            type: 'company',
            status: 'active',
            websiteUrl: null,
            documentationUrl: null,
            description: null,
            countryCode: null,
            sourceKey: 'seed',
            verificationStatus: 'unverified',
            logoKey: null,
            lastVerifiedAt: null,
            createdAt: stamp,
            updatedAt: stamp,
          })
          throw new Error('stage failed')
        })
      ).rejects.toThrow('stage failed')
      expect(
        await prisma.aiOrganization.findUnique({ where: { key } })
      ).toBeNull()
    })

    it('enforces pricing references, nonoverlapping intervals and deterministic money', async () => {
      const routeKey = `route-${tenantA}`
      await prisma.aiRoute.create({
        data: {
          id: routeKey,
          key: routeKey,
          name: 'Pricing route',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      try {
        const data = {
          modelKey: modelA,
          routeKey,
          providerKey,
          sourceKey: 'seed',
          currency: 'USD',
          effectiveFrom: stamp,
          effectiveTo: stamp + 100n,
          inputPerMillion: '0.12345678',
          outputPerMillion: '0.23456789',
          createdAt: stamp,
        }
        const price = await prisma.aiModelRoutePricing.create({
          data: { ...data, id: randomUUID() },
        })
        expect(price.inputPerMillion?.toString()).toBe('0.12345678')
        await expect(
          prisma.aiModelRoutePricing.create({
            data: { ...data, id: randomUUID(), effectiveFrom: stamp + 50n },
          })
        ).rejects.toThrow()
        await expect(
          prisma.aiModelRoutePricing.create({
            data: {
              ...data,
              id: randomUUID(),
              effectiveFrom: stamp + 200n,
              effectiveTo: stamp + 150n,
            },
          })
        ).rejects.toThrow()
        await expect(
          prisma.aiModelRoutePricing.create({
            data: { ...data, id: randomUUID(), modelKey: 'missing-model' },
          })
        ).rejects.toThrow()
        await prisma.aiModelRoutePricing.create({
          data: {
            ...data,
            id: randomUUID(),
            effectiveFrom: stamp + 100n,
            effectiveTo: null,
          },
        })
      } finally {
        await prisma.aiRoute.delete({ where: { key: routeKey } })
      }
    })

    it('reconciles exact identities and improves historical projections without rewriting raw evidence', async () => {
      const projectId = generateId('project'),
        issueId = generateId('issue')
      await prisma.project.create({
        data: {
          id: projectId,
          tenantId: tenantA,
          key: 'RECON',
          slug: projectId,
          name: 'Reconciliation',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await createIssueFixture({
        data: {
          id: issueId,
          tenantId: tenantA,
          projectId,
          number: 1,
          identifier: 'RECON-1',
          title: 'Reconciliation',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      const run = await runs.createRun(orgA, issueId, {
        title: 'Reconciliation',
        executionPattern: 'direct',
      })
      if (!run.data) throw new Error('Run missing')
      const raw = `private/new-${tenantA}`
      const execution = await executions.createExecution(
        orgA,
        run.data.run.id,
        {
          role: 'implementer',
          runtime: {
            harnessKey,
            rawModelIdentifier: raw,
            rawReasoningEffort: 'superthink',
          },
        }
      )
      if (!execution.data) throw new Error('Execution missing')
      expect(execution.data.canonicalModelKey).toBeNull()
      await executions.updateExecution(orgA, execution.data.id, {
        status: 'completed',
      })
      const observation = await prisma.aiModelObservation.findFirstOrThrow({
        where: { tenantId: tenantA, rawModelIdentifier: raw },
      })
      const forbidden = await reconcileObservation(orgB, observation.id, {
        action: 'resolve',
        modelKey: modelB,
      })
      expect(forbidden.error?.code).toBe('projects/ai-catalog-entry-not-found')
      await repository.upsertModelAliasRecord({
        id: randomUUID(),
        modelKey: modelA,
        alias: raw,
        scope: 'tenant',
        tenantId: tenantA,
        harnessKey: null,
        routeKey: null,
        sourceKey: null,
        createdAt: stamp,
        lastSeenAt: stamp,
      })
      expect(
        (await reconcileExactObservations()).resolved
      ).toBeGreaterThanOrEqual(1)
      const after = await prisma.execution.findUniqueOrThrow({
        where: { id: execution.data.id },
      })
      expect(after.canonicalModelKey).toBe(modelA)
      expect(after.modelProviderKey).toBe(providerKey)
      expect(after.rawModelIdentifier).toBe(raw)
      expect(after.rawReasoningEffort).toBe('superthink')
      expect(after.runtimeConfiguration).toEqual(
        execution.data.runtimeConfiguration
      )
      await prisma.aiModel.update({
        where: { key: modelA },
        data: { name: 'Reconciled private model label' },
      })
      const report = await getAiUsage(
        orgA,
        { from: Number(stamp), to: Math.floor(Date.now() / 1000) + 1 },
        'canonical-model'
      )
      expect(report.error).toBeNull()
      expect(report.data?.rows).toMatchObject([
        { key: modelA, label: 'Reconciled private model label', executions: 1 },
      ])
      const resolved = await prisma.aiModelObservation.findUniqueOrThrow({
        where: { id: observation.id },
      })
      expect(resolved).toMatchObject({
        resolutionStatus: 'resolved',
        resolvedModelKey: modelA,
      })
      expect(
        (
          await resolveCatalogModel({
            tenantId: tenantB,
            harnessKey,
            rawModelIdentifier: raw,
            recordObservation: false,
          })
        ).canonicalModelKey
      ).toBeNull()
      expect(
        (
          await reconcileObservation(orgA, observation.id, {
            action: 'reject',
            note: 'Invalid report',
          })
        ).data?.resolutionStatus
      ).toBe('rejected')
      expect(
        (await reconcileObservation(orgA, observation.id, { action: 'reopen' }))
          .data?.resolutionStatus
      ).toBe('unresolved')
      expect(
        (await reconcileObservation(orgA, observation.id, { action: 'review' }))
          .data?.resolutionStatus
      ).toBe('pending')
    })

    it('refines runtime options, preserves bound identity and freezes terminal evidence', async () => {
      const projectId = generateId('project'),
        issueId = generateId('issue')
      await prisma.project.create({
        data: {
          id: projectId,
          tenantId: tenantA,
          key: 'RUNTIME',
          slug: projectId,
          name: 'Runtime',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await createIssueFixture({
        data: {
          id: issueId,
          tenantId: tenantA,
          projectId,
          number: 1,
          identifier: 'RUNTIME-1',
          title: 'Runtime',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      const run = await runs.createRun(orgA, issueId, {
        title: 'Runtime',
        executionPattern: 'direct',
      })
      expect(run.error).toBeNull()
      if (!run.data) throw new Error('Run missing')
      const body = {
        role: 'implementer' as const,
        sourceRef: `runtime-${tenantA}`,
        runtime: {
          harnessKey,
          harnessVersion: 'v1',
          modelKey: modelA,
          routeKey: 'native',
          rawReasoningEffort: 'superthink',
          options: [
            { key: 'reasoning.enabled', value: false },
            { key: 'reasoning.token-budget', value: 16000 },
            { key: 'service-tier', value: 'standard' },
          ],
        },
        usage: {
          inputTokens: 1000,
          outputTokens: 300,
          reportedCost: 0.12345678,
          reportedCurrency: 'USD',
        },
      }
      const created = await executions.createExecution(
        orgA,
        run.data.run.id,
        body
      )
      expect(created.error).toBeNull()
      if (!created.data) throw new Error('Execution missing')
      expect(created.data.modelProviderKey).toBe(providerKey)
      expect(created.data.reasoningCanonical).toBeNull()
      const retry = await executions.createExecution(orgA, run.data.run.id, {
        ...body,
        usage: { outputTokens: 350 },
      })
      expect(retry.data?.id).toBe(created.data.id)
      expect(
        await prisma.executionUsage.findFirst({
          where: { executionId: created.data.id },
        })
      ).toMatchObject({ inputTokens: 1000, outputTokens: 350 })
      await prisma.executionUsage.updateMany({
        where: { executionId: created.data.id },
        data: { calculatedCost: '0.23456789', calculatedCurrency: 'USD' },
      })
      const costs = await prisma.executionUsage.findFirstOrThrow({
        where: { executionId: created.data.id },
      })
      expect(costs.reportedCost?.toString()).toBe('0.12345678')
      expect(costs.calculatedCost?.toString()).toBe('0.23456789')
      for (const runtime of [
        { ...body.runtime, rawReasoningEffort: 'high' },
        {
          ...body.runtime,
          options: [
            ...body.runtime.options,
            { key: 'model.variant', value: 'pro' },
          ],
        },
      ]) {
        const changed = await executions.createExecution(
          orgA,
          run.data.run.id,
          { ...body, runtime }
        )
        expect(changed.error?.code).toBe('projects/execution-source-conflict')
      }
      const conflict = await executions.createExecution(orgA, run.data.run.id, {
        ...body,
        runtime: {
          ...body.runtime,
          options: [{ key: 'service-tier', value: 'priority' }],
        },
      })
      expect(conflict.error?.code).toBe('projects/execution-source-conflict')
      const identityChange = await executions.updateExecution(
        orgA,
        created.data.id,
        {
          runtime: {
            modelKey: modelB,
            harnessVersion: 'v2',
            routeKey: 'openrouter',
          },
        }
      )
      expect(identityChange.error?.code).toBe('projects/identity-immutable')
      const updated = await executions.updateExecution(orgA, created.data.id, {
        status: 'running',
        runtime: {
          harnessVersion: 'v1',
          routeKey: 'native',
          modelKey: modelA,
          options: [
            { key: 'reasoning.enabled', value: true },
            { key: 'reasoning.token-budget', value: 0 },
            { key: 'service-tier', value: 'priority' },
          ],
        },
      })
      expect(updated.error).toBeNull()
      expect(updated.data).toMatchObject({
        modelKey: modelA,
        harnessVersion: 'v1',
        routeKey: 'native',
        rawReasoningEffort: 'superthink',
        runtimeConfiguration: {
          harness: { version: 'v1' },
          route: { routeKey: 'native' },
          options: [
            { effectiveValue: true },
            { effectiveValue: 0 },
            { effectiveValue: 'priority' },
            { effectiveValue: 'superthink' },
          ],
        },
      })
      expect(
        await prisma.deliveryEvent.count({
          where: {
            executionId: created.data.id,
            eventType: 'execution.runtime-attribution-changed',
          },
        })
      ).toBe(1)
      // Completion is a managed claim under the admission gate: attach a
      // live session lease to the execution before terminalizing, mirroring
      // runtime observation.
      const admittedSessionResult = await sessions.createOrResumeSession(orgA, {
        projectId,
        harnessKey: 'codex',
      })
      if (!admittedSessionResult.data) throw new Error('Session missing')
      const admittedSession = admittedSessionResult.data.session
      await prisma.execution.update({
        where: { id: created.data.id },
        data: { harnessSessionId: admittedSession.id },
      })
      const terminal = await executions.updateExecution(orgA, created.data.id, {
        status: 'completed',
      })
      expect(terminal.error).toBeNull()
      const rejected = await executions.updateExecution(orgA, created.data.id, {
        runtime: { routeKey: 'native' },
      })
      expect(rejected.error?.code).toBe('projects/invalid-execution-transition')
      const historical = await prisma.execution.update({
        where: { id: created.data.id },
        data: { reasoningEffort: 'ultra' },
      })
      const readable = await executions.retrieveExecution(orgA, historical.id)
      expect(executionSchema.parse(readable.data).reasoningEffort).toBe('ultra')
      expect(readable.data?.runtimeConfiguration).toEqual(
        terminal.data?.runtimeConfiguration
      )
    })

    it('serializes concurrent partial client usage updates without P2002, lost fields, currency drift or cross-tenant writes', async () => {
      const projectId = generateId('project'),
        issueId = generateId('issue')
      await prisma.project.create({
        data: {
          id: projectId,
          tenantId: tenantA,
          key: 'USAGE',
          slug: projectId,
          name: 'Usage concurrency',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await createIssueFixture({
        data: {
          id: issueId,
          tenantId: tenantA,
          projectId,
          number: 1,
          identifier: 'USAGE-1',
          title: 'Usage concurrency',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      const run = await runs.createRun(orgA, issueId, {
        title: 'Usage concurrency',
        executionPattern: 'direct',
      })
      expect(run.error).toBeNull()
      if (!run.data) throw new Error('Run missing')
      const created = await executions.createExecution(orgA, run.data.run.id, {
        role: 'implementer',
        runtime: { harnessKey, modelKey: modelA, routeKey: 'native' },
      })
      expect(created.error).toBeNull()
      if (!created.data) throw new Error('Execution missing')
      const executionId = created.data.id

      await Promise.all([
        recordClientUsage(tenantA, executionId, {
          inputTokens: 1000,
          reportedCost: 0.12345678,
          reportedCurrency: 'EUR',
        }),
        recordClientUsage(tenantA, executionId, {
          outputTokens: 350,
          cacheReads: 200,
        }),
        recordClientUsage(tenantA, executionId, {
          cacheWrites: 50,
          reasoningTokens: 25,
          durationMs: 42,
        }),
        // Cross-tenant attempt must be ignored and must not alter tenantA usage.
        recordClientUsage(tenantB, executionId, {
          inputTokens: 999_999,
          outputTokens: 999_999,
          reportedCost: 99,
          reportedCurrency: 'GBP',
        }),
      ])

      const observations = await prisma.usageObservation.findMany({
        where: { tenantId: tenantA, executionId, source: 'client-report' },
      })
      expect(observations).toHaveLength(1)
      expect(observations[0]).toMatchObject({
        inputTokens: 1000,
        cachedInputTokens: 200,
        cacheWriteTokens: 50,
        outputTokens: 350,
        reasoningTokens: 25,
      })
      expect(observations[0]!.reportedCost?.toString()).toBe('0.12345678')

      const usage = await prisma.executionUsage.findUniqueOrThrow({
        where: { tenantId_executionId: { tenantId: tenantA, executionId } },
      })
      expect(usage).toMatchObject({
        inputTokens: 1000,
        cachedInputTokens: 200,
        cacheReads: 200,
        cacheWrites: 50,
        outputTokens: 350,
        reasoningTokens: 25,
        durationMs: 42,
        reportedCurrency: 'EUR',
      })
      expect(usage.reportedCost?.toString()).toBe('0.12345678')
      expect(
        await prisma.usageObservation.count({ where: { tenantId: tenantB } })
      ).toBe(0)
    })

    it('preserves supportsReasoning when upsertModelByKey updates without replacing capabilities', async () => {
      const reasoningKey = `reasoning-${randomUUID()}`
      const baseModel = {
        id: generateId('aiModel'),
        key: reasoningKey,
        name: 'Reasoning Model',
        providerKey,
        iconKey: null,
        aliases: [],
        family: null,
        upstreamModelId: null,
        developerOrgKey: null,
        lifecycle: 'active',
        recordClass: 'canonical',
        verificationStatus: 'verified',
        capabilities: { reasoning: true },
        contextWindow: null,
        maxOutputTokens: null,
        releasedAt: null,
        deprecatedAt: null,
        documentationUrl: null,
        sourceKey: null,
        firstSeenAt: stamp,
        lastSeenAt: stamp,
        lastVerifiedAt: stamp,
        metadata: null,
        updatedAt: stamp,
        createdAt: stamp,
      }
      try {
        await repository.upsertModelByKey(baseModel)
        // Updating with capabilities: null leaves the stored capabilities JSON
        // untouched (`capabilities ?? undefined`), so supportsReasoning must stay true.
        await repository.upsertModelByKey({
          ...baseModel,
          name: 'Reasoning Model Updated',
          capabilities: null,
          updatedAt: stamp + 1n,
        })
        const stored = await prisma.aiModel.findUniqueOrThrow({
          where: { key: reasoningKey },
        })
        expect(stored.capabilities).toEqual({ reasoning: true })
        expect(stored.supportsReasoning).toBe(true)
      } finally {
        await prisma.aiModel.deleteMany({ where: { key: reasoningKey } })
      }
    })
  }
)
