import {
  VOCABULARY_VERSION,
  agentVocabularyBlock,
} from '@876/projects/vocabulary'
import { softwareVocabularyBlock } from '@876/projects/software-vocabulary'
import { PROJECTS_SERVER_INSTRUCTIONS } from './instructions'

export { VOCABULARY_VERSION }

/** Compose runtime tracking rules with the canonical vocabulary. */
export function buildServerInstructions(): string {
  return `${PROJECTS_SERVER_INSTRUCTIONS}\n${agentVocabularyBlock()}\n${softwareVocabularyBlock()}\n`
}
