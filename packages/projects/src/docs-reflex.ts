import type {
  DocsCheckpointInput,
  DocsPublishInput,
} from './types/docs-progressive'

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
    : { boundary: 'run-completion', revision: null }
}
