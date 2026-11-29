import { afterEach, describe, expect, it, vi } from 'vitest'
import { config } from './handlers.test-fixtures.js'
import { resolveCallerExecutionIdWithBinding } from './delegate-tools.js'
import {
  inheritedParentSession,
  setCurrentSession,
} from './agent-session-tools.js'

afterEach(() => {
  vi.unstubAllEnvs()
  setCurrentSession(undefined)
})

describe('MCP caller and parent resolution (PROJ-210)', () => {
  it('delegates as the hook-bound session when no session was started on this connection', async () => {
    vi.stubEnv('CLAUDE_SESSION_ID', 'sess-orch')
    const readBinding = vi.fn(async () => ({
      harness: 'claude-code',
      organizationId: config.organizationId,
      sessionId: 'agex_orch',
    }))
    expect(
      await resolveCallerExecutionIdWithBinding(config as never, readBinding)
    ).toBe('agex_orch')
    expect(readBinding).toHaveBeenCalledWith(expect.any(String), 'sess-orch')
  })

  it('ignores a binding for another organization and prefers the current session', async () => {
    vi.stubEnv('CLAUDE_SESSION_ID', 'sess-orch')
    const other = async () => ({
      harness: 'claude-code',
      organizationId: 'org_other',
      sessionId: 'agex_other',
    })
    expect(
      await resolveCallerExecutionIdWithBinding(config as never, other)
    ).toBeNull()
    setCurrentSession('agex_current')
    expect(
      await resolveCallerExecutionIdWithBinding(config as never, other)
    ).toBe('agex_current')
  })

  it('session.start inherits the launching orchestrator from PROJECTS_PARENT_SESSION', async () => {
    expect(
      await inheritedParentSession(null, {
        PROJECTS_PARENT_SESSION: 'agex_orch',
      })
    ).toBe('agex_orch')
    expect(
      await inheritedParentSession('sess-self', {
        PROJECTS_PARENT_SESSION: 'claude-code:sess-self',
      })
    ).toBeUndefined()
    expect(await inheritedParentSession(null, {})).toBeUndefined()
  })
})
