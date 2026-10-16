/**
 * Guard/evidence reconciliation (§8.2, negative proof). Every mutating tool
 * that executed must match a guard decision; anything else is an unguarded
 * mutation that revokes admission.
 */
export type ToolEvidence = {
  sessionId: string
  agentId: string | null
  toolUseId: string | null
  tool: string
  toolClass: 'mutating' | 'spawn' | 'read-only' | 'control-plane'
  startedAt: number
  /** Hash of the normalized tool arguments, when the source provides it. */
  argsHash: string | null
}

export type GuardDecisionEvidence = {
  sessionId: string
  agentId: string | null
  toolUseId: string | null
  tool: string | null
  at: number
  argsHash?: string | null
}

export function findUnguardedMutations(
  decisions: GuardDecisionEvidence[],
  evidence: ToolEvidence[],
  windowSec = 60
): ToolEvidence[] {
  const unguarded: ToolEvidence[] = []
  for (const item of evidence) {
    if (item.toolClass !== 'mutating' && item.toolClass !== 'spawn') continue
    const guarded = decisions.some((decision) => {
      if (decision.sessionId !== item.sessionId) return false
      if (
        decision.toolUseId &&
        item.toolUseId &&
        decision.toolUseId === item.toolUseId
      )
        return true
      if (decision.toolUseId || item.toolUseId) return false
      if (decision.tool !== item.tool) return false
      if (Math.abs(decision.at - item.startedAt) > windowSec) return false
      if (decision.argsHash && item.argsHash)
        return decision.argsHash === item.argsHash
      return true
    })
    if (!guarded) unguarded.push(item)
  }
  return unguarded
}
