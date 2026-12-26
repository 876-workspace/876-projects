import type {
  UsageCompleteness,
  UsageGrain,
  UsageIncompleteReason,
  UsageSource,
} from '@876/projects'

/** Keys of records that the earlier reader stored. */
export const LEGACY_KEY_PREFIX = 'legacy:'

export type CompletenessRecord = {
  requestKey: string
  source: UsageSource | string
  grain: UsageGrain | string
  inputTokens: number | null
  outputTokens: number | null
}

export type UsageState = {
  completeness: UsageCompleteness
  incompleteReasons: UsageIncompleteReason[]
}

/** The tool's total may differ this much from the captured sum without a reason. */
const TOTAL_TOLERANCE_RATIO = 0.01
const TOTAL_TOLERANCE_TOKENS = 1_000

/** Whether usage can be trusted, and every reason why it cannot. */
export function completenessOf(input: {
  /** The records that count for the execution. */
  records: readonly CompletenessRecord[]
  /** The last read after the session ended has finished. */
  finalRead: boolean
  fileMissing: boolean
  harnessTotalTokens: bigint | null
  capturedTotalTokens: bigint
}): UsageState {
  const { records } = input
  if (records.length === 0)
    return {
      completeness: 'unavailable',
      incompleteReasons: input.fileMissing ? ['file-missing'] : [],
    }

  const isLegacy = (row: CompletenessRecord) =>
    row.requestKey.startsWith(LEGACY_KEY_PREFIX)
  const isSelfReport = (row: CompletenessRecord) => row.source === 'self-report'
  const reasons: UsageIncompleteReason[] = []
  // Self-reports and old records name their own reason; no read will finish them.
  if (
    !input.finalRead &&
    records.some((row) => !isLegacy(row) && !isSelfReport(row))
  )
    reasons.push('running')
  if (records.some(isLegacy)) reasons.push('older-reader')
  if (records.every(isSelfReport)) reasons.push('self-reported')
  if (
    records.some((row) => row.inputTokens === null || row.outputTokens === null)
  )
    reasons.push('missing-counts')
  if (input.harnessTotalTokens !== null) {
    const missing = input.harnessTotalTokens - input.capturedTotalTokens
    if (
      missing > TOTAL_TOLERANCE_TOKENS &&
      Number(missing) >
        Number(input.capturedTotalTokens) * TOTAL_TOLERANCE_RATIO
    )
      reasons.push('tool-total-higher')
  }
  if (input.fileMissing) reasons.push('file-missing')
  return {
    completeness: reasons.length === 0 ? 'complete' : 'partial',
    incompleteReasons: reasons,
  }
}

/** The state of a group from the states of its executions. */
export function groupCompleteness(
  states: Iterable<UsageState & { executions: number }>
): UsageState & { executions: number; incompleteExecutions: number } {
  const reasons = new Set<UsageIncompleteReason>()
  let incompleteExecutions = 0
  let captured = 0
  let executions = 0
  for (const state of states) {
    executions += state.executions
    if (state.completeness !== 'unavailable') captured += state.executions
    if (state.completeness === 'complete') continue
    incompleteExecutions += state.executions
    for (const reason of state.incompleteReasons) reasons.add(reason)
  }
  return {
    completeness:
      captured === 0
        ? 'unavailable'
        : incompleteExecutions === 0
          ? 'complete'
          : 'partial',
    incompleteReasons: [...reasons].sort(),
    executions,
    incompleteExecutions,
  }
}
