import type {
  DocsCheckpointInput,
  DocsPublishInput,
} from './types/docs-progressive'
import type {
  DocsSourceEvidence,
  DocsPublicationBoundary,
} from './types/docs-publication'
import { docsPublicationEvidenceSchema } from './types/docs-publication'

export function resolveDocsPublicationBoundary(input: {
  source?: DocsSourceEvidence | null
  completedRun?: boolean
  providerMergeRevision?: string | null
}): { boundary: DocsPublicationBoundary; revision: string | null } {
  if (input.providerMergeRevision)
    return { boundary: 'provider-merge', revision: input.providerMergeRevision }
  if (input.source?.worktree?.clean && input.source.vcs?.revision)
    return { boundary: 'local-commit', revision: input.source.vcs.revision }
  return {
    boundary: input.completedRun ? 'run-completion' : 'workspace-observation',
    revision: null,
  }
}

export function hasDurableDocsImpact(
  input: Pick<
    DocsCheckpointInput,
    'intent' | 'implemented' | 'changes' | 'paths'
  >
): boolean {
  if (input.intent === 'brainstorm') return false
  if (input.intent === 'accepted-decision' && !input.implemented) return false
  if (input.intent === 'explanation') return input.paths.length > 0
  return input.implemented && input.changes.length > 0
}

export function localDocsPublicationBoundary(
  revision: string | null,
  committed: boolean
): DocsPublishInput {
  return committed && revision
    ? { boundary: 'local-commit', revision }
    : { boundary: 'workspace-observation', revision: null }
}

export function docsPublicationLabel(publication?: {
  boundary: DocsPublicationBoundary | null
  revision: string | null
  evidence?: unknown
}): string {
  const parsed = docsPublicationEvidenceSchema.safeParse(publication?.evidence)
  if (
    !publication?.boundary ||
    !parsed.success ||
    parsed.data.boundary !== publication.boundary
  )
    return 'Unknown verification state'
  const evidence = parsed.data
  switch (publication.boundary) {
    case 'workspace-observation':
      return evidence.sourceKey
        ? 'Observed in workspace · Not committed'
        : 'Unknown verification state'
    case 'run-completion':
      return evidence.runId
        ? 'Completed Run · Not committed'
        : 'Unknown verification state'
    case 'local-commit':
      return publication.revision &&
        evidence.sourceKey &&
        evidence.worktree?.clean &&
        evidence.vcs?.revision === publication.revision
        ? `Verified at ${publication.revision.slice(0, 7)}`
        : 'Unknown verification state'
    case 'provider-merge':
      return publication.revision &&
        evidence.providerMergeRevision === publication.revision
        ? `Verified after merge ${publication.revision.slice(0, 7)}`
        : 'Unknown verification state'
  }
}
