import {
  docsCheckpointInputSchema,
  type DocsCheckpointInput,
} from '@876/projects/contracts'
import { hasDurableDocsImpact } from '@876/projects/docs-reflex'
import { fingerprintJsonContract } from '@876/projects/fingerprints'
import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'

export function getReflexState(
  tenantId: string,
  projectId: string,
  runId: string
) {
  return prisma.docsReflexState.findUnique({
    where: { tenantId_projectId_runId: { tenantId, projectId, runId } },
  })
}

export async function markObservedSectionsStale(
  tenantId: string,
  projectId: string,
  paths: string[]
) {
  if (!paths.length) return
  await prisma.docsSection.updateMany({
    where: {
      tenantId,
      projectId,
      OR: paths.map((path) => ({
        provenance: { path: ['sources'], array_contains: [{ path }] },
      })),
    },
    data: { possiblyStale: true },
  })
}

export async function recordCheckpoint(
  tenantId: string,
  projectId: string,
  input: DocsCheckpointInput
) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw(
      Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${tenantId}), hashtext(${input.runId}))`
    )
    const current = await tx.docsReflexState.findUnique({
      where: {
        tenantId_projectId_runId: { tenantId, projectId, runId: input.runId },
      },
    })
    const previous = current
      ? docsCheckpointInputSchema.parse(current.observation)
      : null
    const checkpointKey = fingerprintJsonContract('docs-area-batch', {
      runId: input.runId,
      changes: [...input.changes].sort(),
      paths: [...input.paths].sort(),
      topics: [...input.topics].sort(),
      intent: input.intent,
      implemented: input.implemented,
      revision: input.source?.vcs?.revision ?? null,
      clean: input.source?.worktree?.clean ?? false,
      references: (input.references ?? [])
        .map((reference) => [
          reference.sourceId,
          reference.sourcePath,
          reference.observedRevision,
          reference.fingerprint,
        ])
        .sort(),
      failures: input.referenceFailures ?? [],
    }).fingerprint
    const seen = Array.isArray(current?.checkpointKeys)
      ? current.checkpointKeys.filter(
          (key): key is string => typeof key === 'string'
        )
      : []
    const replay = seen.includes(checkpointKey)
    const references = new Map(
      (previous?.references ?? []).map((reference) => [
        `${reference.sourceId}:${reference.collectorKey}:${reference.sourcePath}`,
        reference,
      ])
    )
    for (const reference of input.references ?? []) {
      const key = `${reference.sourceId}:${reference.collectorKey}:${reference.sourcePath}`
      if (
        !references.has(key) ||
        references.get(key)!.collectedAt < reference.collectedAt
      )
        references.set(key, reference)
    }
    const observation = {
      ...input,
      source:
        input.source &&
        input.source.observedAt >= (previous?.source?.observedAt ?? 0)
          ? input.source
          : previous?.source,
      referenceFailures: input.referenceFailures ?? previous?.referenceFailures,
      references: [...references.values()].slice(-4),
      paths: [...new Set([...(previous?.paths ?? []), ...input.paths])].slice(
        -200
      ),
      topics: [
        ...new Set([...(previous?.topics ?? []), ...input.topics]),
      ].slice(-20),
      changes: [
        ...new Set([...(previous?.changes ?? []), ...input.changes]),
      ].slice(-30),
    }
    const dirty = Boolean(
      current?.dirty || (!replay && hasDurableDocsImpact(input))
    )
    const status =
      replay && current
        ? current.status
        : dirty
          ? 'pending'
          : 'reviewed-no-change'
    return tx.docsReflexState.upsert({
      where: {
        tenantId_projectId_runId: { tenantId, projectId, runId: input.runId },
      },
      create: {
        checkpointKeys: [checkpointKey],
        id: generateId('docsReflex'),
        tenantId,
        projectId,
        runId: input.runId,
        dirty,
        observation: JSON.parse(
          JSON.stringify(observation)
        ) as Prisma.InputJsonValue,
        status,
        metrics: {},
        updatedAt: BigInt(Math.floor(Date.now() / 1000)),
      },
      update: {
        checkpointKeys: [...new Set([...seen, checkpointKey])].slice(-256),
        dirty,
        observation: JSON.parse(
          JSON.stringify(observation)
        ) as Prisma.InputJsonValue,
        status,
        updatedAt: BigInt(Math.floor(Date.now() / 1000)),
      },
    })
  })
}

export function recordReflexOutcome(
  tenantId: string,
  projectId: string,
  runId: string,
  status: string,
  metrics: Prisma.InputJsonValue
) {
  return prisma.docsReflexState.updateMany({
    where: { tenantId, projectId, runId },
    data: {
      status,
      dirty: status === 'needs-attention' || status === 'pending',
      metrics,
      updatedAt: BigInt(Math.floor(Date.now() / 1000)),
    },
  })
}
