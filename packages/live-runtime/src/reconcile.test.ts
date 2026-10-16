import { describe, expect, it } from 'vitest'
import {
  findUnguardedMutations,
  type GuardDecisionEvidence,
  type ToolEvidence,
} from './reconcile'

const NOW = 1_792_123_456

function evidence(overrides: Partial<ToolEvidence> = {}): ToolEvidence {
  return {
    sessionId: 'native_1',
    agentId: null,
    toolUseId: 'call_1',
    tool: 'apply_patch',
    toolClass: 'mutating',
    startedAt: NOW,
    argsHash: 'hash_1',
    ...overrides,
  }
}

function decision(
  overrides: Partial<GuardDecisionEvidence> = {}
): GuardDecisionEvidence {
  return {
    sessionId: 'native_1',
    agentId: null,
    toolUseId: 'call_1',
    tool: 'apply_patch',
    at: NOW,
    argsHash: 'hash_1',
    ...overrides,
  }
}

describe('findUnguardedMutations', () => {
  it('matches by exact tool-call id', () => {
    expect(findUnguardedMutations([decision()], [evidence()])).toEqual([])
  })

  it('flags mutating evidence with no guard decision', () => {
    expect(findUnguardedMutations([], [evidence()])).toEqual([evidence()])
  })

  it('matches by tool plus time window when ids are absent', () => {
    const anonymous = evidence({ toolUseId: null })
    expect(
      findUnguardedMutations(
        [decision({ toolUseId: null, at: NOW + 30 })],
        [anonymous]
      )
    ).toEqual([])
    expect(
      findUnguardedMutations(
        [decision({ toolUseId: null, at: NOW + 61 })],
        [anonymous]
      )
    ).toEqual([anonymous])
  })

  it('requires args agreement when both sides hash arguments', () => {
    expect(
      findUnguardedMutations(
        [decision({ toolUseId: null, argsHash: 'hash_other' })],
        [evidence({ toolUseId: null })]
      )
    ).toEqual([evidence({ toolUseId: null })])
  })

  it('never matches across sessions', () => {
    expect(
      findUnguardedMutations(
        [decision({ sessionId: 'native_other' })],
        [evidence()]
      )
    ).toEqual([evidence()])
  })

  it('ignores read-only and control-plane evidence', () => {
    expect(
      findUnguardedMutations(
        [],
        [
          evidence({ toolClass: 'read-only', tool: 'update_plan' }),
          evidence({
            toolClass: 'control-plane',
            tool: 'mcp__876_projects__x',
          }),
        ]
      )
    ).toEqual([])
  })

  it('covers spawn-class evidence like any mutation', () => {
    expect(
      findUnguardedMutations(
        [],
        [evidence({ toolClass: 'spawn', tool: 'Task' })]
      )
    ).toHaveLength(1)
    expect(
      findUnguardedMutations(
        [decision({ tool: 'Task' })],
        [evidence({ toolClass: 'spawn', tool: 'Task' })]
      )
    ).toEqual([])
  })
})
