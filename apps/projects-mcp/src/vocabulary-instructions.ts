import {
  VOCABULARY_VERSION,
  agentVocabularyBlock,
} from '@876/projects/vocabulary'
import { softwareVocabularyBlock } from '@876/projects/software-vocabulary'
import { PROJECTS_WRITING_GUIDANCE } from '@876/projects/document-quality'

export { VOCABULARY_VERSION }

const PROGRESSIVE_DOCS_GUIDANCE = `## Progressive software documentation
Use docs_check over changed source paths for coverage and compact templates. Use docs_write to publish source-anchored documentation units. Keep plans, todos, execution reports and delivery narration outside Docs. Docs describe the existing software. Repository documentation is written only when the project allows it or the user requests it.`

/**
 * Vocabulary and writing guidance, served on demand as the `876://vocabulary`
 * resource instead of consuming every profile's server instructions.
 */
export function vocabularyResourceText(): string {
  return `${agentVocabularyBlock()}\n${softwareVocabularyBlock()}\n${PROJECTS_WRITING_GUIDANCE}\n${PROGRESSIVE_DOCS_GUIDANCE}\n`
}
