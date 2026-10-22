import {
  docsSourceEvidenceSchema,
  type DocsPublicationBoundary,
  type DocsSourceEvidence,
} from '@876/projects/contracts'
import { resolveDocsPublicationBoundary } from '@876/projects/docs-reflex'
import { fingerprintJsonContract } from '@876/projects/fingerprints'
import { Prisma } from '../../db/generated/prisma/client.js'

export class PublicationEvidenceError extends Error {}
export type PublicationInput = {
  requested?: DocsPublicationBoundary
  revision?: string | null
  source?: DocsSourceEvidence | null
  sourceId?: string | null
  runId?: string | null
  providerMergeRevision?: string | null
  areaSessionId?: string | null
  completionSource?: DocsSourceEvidence
}

// Decisive reads share the publication transaction. Historical evidence comes
// from this operation, never from a later mutable ProjectSource observation.
export async function resolvePublicationTx(
  tx: Prisma.TransactionClient,
  tenantId: string,
  projectId: string,
  input: PublicationInput
) {
  const source = input.source
    ? docsSourceEvidenceSchema.parse(input.source)
    : null
  if (
    source?.worktree &&
    (source.worktree.scope ?? '') !== (source.rootPath ?? '')
  )
    throw new PublicationEvidenceError(
      'Clean worktree evidence must cover the observed source root.'
    )
  const completionSource = input.completionSource
    ? docsSourceEvidenceSchema.parse(input.completionSource)
    : undefined
  const changed = Boolean(
    completionSource &&
    (completionSource.key !== source?.key ||
      completionSource.vcs?.revision !== source?.vcs?.revision ||
      completionSource.worktree?.clean !== source?.worktree?.clean ||
      completionSource.worktree?.scope !== source?.worktree?.scope)
  )
  let sourceId: string | null = null
  if (source) {
    const row = await tx.projectSource.findFirst({
      where: {
        tenantId,
        projectId,
        ...(input.sourceId ? { id: input.sourceId } : { key: source.key }),
      },
    })
    if (!row || row.key !== source.key)
      throw new PublicationEvidenceError(
        'Publication source must belong to this Project and match its observation.'
      )
    sourceId = row.id
  } else if (input.sourceId)
    throw new PublicationEvidenceError(
      'Publication source requires its exact observation.'
    )
  const run = input.runId
    ? (
        await tx.$queryRaw<
          Array<{
            id: string
            completed_at: bigint | null
            result: string | null
          }>
        >(
          Prisma.sql`SELECT id, completed_at, result FROM projects_runs WHERE id=${input.runId} AND tenant_id=${tenantId} AND project_id=${projectId} FOR SHARE`
        )
      )[0]
    : null
  const completed = run?.result === 'completed'
  if (input.requested === 'run-completion' && !completed)
    throw new PublicationEvidenceError(
      'Run completion publication requires a completed Run in this Project.'
    )
  if (
    input.requested === 'provider-merge' &&
    (!input.providerMergeRevision ||
      (input.revision && input.revision !== input.providerMergeRevision))
  )
    throw new PublicationEvidenceError(
      'Provider publication requires a verified merge revision.'
    )
  if (
    input.requested === 'local-commit' &&
    (changed ||
      !source?.worktree?.clean ||
      !source.vcs?.revision ||
      source.vcs.revision !== input.revision)
  )
    throw new PublicationEvidenceError(
      'Local commit publication requires matching clean client-observed source evidence.'
    )
  const resolved = resolveDocsPublicationBoundary({
    source,
    completedRun: completed,
    providerMergeRevision: input.providerMergeRevision,
  })
  const boundary = input.requested ?? resolved.boundary
  const revision =
    boundary === 'local-commit'
      ? source!.vcs!.revision
      : boundary === 'provider-merge'
        ? input.providerMergeRevision!
        : null
  return {
    boundary,
    revision,
    evidence: {
      boundary,
      sourceId,
      sourceKey: source?.key ?? null,
      observedAt: source?.observedAt ?? null,
      vcs: source?.vcs ?? null,
      worktree: source?.worktree ?? null,
      runId: completed ? run!.id : null,
      runCompletedAt:
        completed && run!.completed_at !== null
          ? Number(run!.completed_at)
          : null,
      providerMergeRevision: boundary === 'provider-merge' ? revision : null,
      areaSessionId: input.areaSessionId ?? null,
      completionSource,
      sourceStateChanged: changed,
      observationFingerprint: source
        ? fingerprintJsonContract('docs-source-observation', source).fingerprint
        : null,
    },
  }
}
