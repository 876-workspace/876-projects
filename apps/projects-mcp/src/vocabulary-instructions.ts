import {
  VOCABULARY_VERSION,
  agentVocabularyBlock,
} from '@876/projects/vocabulary'
import { softwareVocabularyBlock } from '@876/projects/software-vocabulary'
import { PROJECTS_SERVER_INSTRUCTIONS } from './instructions'
import { PROJECTS_WRITING_GUIDANCE } from '@876/projects/document-quality'

export { VOCABULARY_VERSION }

/** Compose runtime tracking rules with the canonical vocabulary. */
export function buildServerInstructions(): string {
  return `${PROJECTS_SERVER_INSTRUCTIONS}\n${agentVocabularyBlock()}\n${softwareVocabularyBlock()}\n${PROJECTS_WRITING_GUIDANCE}\n${PROGRESSIVE_DOCS_GUIDANCE}\n`
}

const PROGRESSIVE_DOCS_GUIDANCE = `## Progressive software documentation
Docs belongs to the Project; Git, repositories and provider connections are optional evidence.
Use the relevant Docs included in development_work_prepare and development_resume. Do not repeat docs_context when that context is sufficient.
Accumulate bounded source observations while investigating. At coherent segments, pre-commit, verification and completion, include meaningful durable changes and evidence in the existing development_reconcile or runs_complete docs payload.
Docs affected means reconcile relevant concepts and patch only evidence-supported sections before completion. Search existing concepts, aliases and pages before creating a semantic concept. Preserve unaffected prose and cite authored provenance.
Formatting, tests and behavior-preserving refactors require no authored Docs changes and no dedicated Docs MCP calls. Brainstorms do not mutate Docs. Accepted decisions remain rationale until implemented. Code-grounded explanations may deepen Docs.
Use docs_document_area for explicit bounded learning; orientation=true creates a one-time Start here overview marked orientation/unreviewed. Collect authoritative OpenAPI and error registries through existing reconciliation; snapshots publish at completion. Collector failure means Docs needs attention and leaves implementation intact.
Keep Plans, todos, Run reports and delivery narration outside Docs. Record reviewed-no-change where appropriate. GitHub strengthens verification without enabling Docs.`
