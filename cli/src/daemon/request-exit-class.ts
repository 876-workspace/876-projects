import type { ExecutionExitClass } from '@876/projects'

import type { ExitClassification } from './classify.js'

/**
 * How a process ended, in the classes the execution board shows. An
 * out-of-memory kill is checked first and is never read as quota: the harness
 * output of a killed worker can still quote an earlier limit message.
 */
export function requestExitClass(input: {
  classification: Pick<
    ExitClassification,
    'endClass' | 'runtimeStatus' | 'reportsUnknown'
  >
  cause: 'exit' | 'max-runtime' | 'cancelled' | 'lost' | 'dependency-failed'
  /** A signal ended the process and nothing here sent it. */
  signal: string | null
  exitKnown: boolean
  oomKilled: boolean
}): ExecutionExitClass {
  const { classification, cause } = input
  if (classification.reportsUnknown) return 'unknown'
  if (input.oomKilled || classification.endClass === 'oom') return 'oom'
  if (cause === 'cancelled') return 'cancelled'
  if (cause === 'lost' || classification.runtimeStatus === 'lost')
    return 'machine-lost'
  if (classification.endClass === 'quota') return 'quota'
  if (classification.endClass === 'auth') return 'auth'
  if (cause === 'max-runtime' || cause === 'dependency-failed') return 'failed'
  if (classification.endClass === 'ok') return 'completed'
  if (classification.endClass === 'killed')
    return input.signal ? 'external-kill' : 'failed'
  if (classification.endClass === 'crash')
    return input.exitKnown ? 'failed' : 'unknown'
  return 'unknown'
}
