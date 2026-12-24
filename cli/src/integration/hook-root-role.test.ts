import { describe, expect, it } from 'vitest'
import { rootConversationIdentity } from './hook-run.js'

describe('rootConversationIdentity', () => {
  const observed = { harness: 'claude-code', source: 'observed' as const }

  it('marks a conversation the hook starts on its own as an orchestrator', () => {
    expect(rootConversationIdentity(observed, false)).toEqual({
      ...observed,
      role: 'orchestrator',
    })
  })

  it('leaves launched workers and sub-agents without the orchestrator role', () => {
    expect(rootConversationIdentity(observed, true)).toEqual(observed)
  })

  it('keeps a role the harness already reported', () => {
    expect(
      rootConversationIdentity({ ...observed, role: 'reviewer' }, false)
    ).toEqual({ ...observed, role: 'reviewer' })
  })
})
