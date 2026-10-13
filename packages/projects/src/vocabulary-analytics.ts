/**
 * Vocabulary analytics taxonomy (PROJ-661). Events record concept keys,
 * never raw query text.
 */
import type { ConceptKey } from './vocabulary'

export type VocabularySignal =
  | {
      name: 'search_resolved'
      concept: ConceptKey
    }
  | {
      name: 'structure_created'
      kind: 'goal' | 'milestone' | 'cycle'
      via: 'user' | 'agent'
    }
  | {
      name: 'structure_corrected'
      kind: 'goal' | 'milestone' | 'cycle'
      /** User edited/deleted agent-created structure within the window. */
      withinWindow: boolean
    }

export interface VocabularySink {
  record(signal: VocabularySignal): void
}

/** No-op sink for server contexts without telemetry. */
export const noopVocabularySink: VocabularySink = {
  record() {},
}

let activeSink: VocabularySink = noopVocabularySink

export function setVocabularySink(sink: VocabularySink): void {
  activeSink = sink
}

export function recordVocabularySignal(signal: VocabularySignal): void {
  activeSink.record(signal)
}
