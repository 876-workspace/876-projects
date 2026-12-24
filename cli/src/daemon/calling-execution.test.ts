import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { writeState } from '@876/projects/agent-session-state'
import type { AgentSession, AgentSessionStatus } from '@876/projects'
import { resolveCallingExecutionId } from './commands.js'
import { resumeEnv } from './child-env.js'

let home: string
beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'calling-exec-'))
})
afterEach(async () => {
  await rm(home, { recursive: true, force: true })
})

const live = (
  id: string,
  nativeRef?: string
): AgentSession & AgentSessionStatus =>
  ({ id, nativeRef, state: 'active', endedAt: null, children: [] }) as never

describe('resolveCallingExecutionId (PROJ-210)', () => {
  it('resolves the hooked PROJECTS_PARENT_SESSION through the hook state', async () => {
    await writeState(home, 'sess-orch', {
      harness: 'claude-code',
      sessionId: 'agex_orch',
    })
    const sessionLookup = vi.fn(async () => ({
      status: 'found' as const,
      session: live('agex_orch'),
    }))
    expect(
      await resolveCallingExecutionId(home, undefined, {
        env: { PROJECTS_PARENT_SESSION: 'claude-code:sess-orch' },
        api: { sessionLookup, liveSessions: vi.fn() },
      })
    ).toBe('agex_orch')
    expect(sessionLookup).toHaveBeenCalledWith('agex_orch')
  })

  it('finds the live session by ref when the local binding ended or is missing', async () => {
    await writeState(home, 'sess-orch', {
      harness: 'claude-code',
      sessionId: 'agex_old',
    })
    const api = {
      sessionLookup: vi.fn(async () => ({
        status: 'found' as const,
        session: { ...live('agex_old'), state: 'ended' } as AgentSessionStatus,
      })),
      liveSessions: vi.fn(
        async () =>
          [
            {
              ...live('root'),
              children: [live('agex_new', 'claude-code:sess-orch')],
            },
          ] as AgentSession[]
      ),
    }
    expect(
      await resolveCallingExecutionId(home, undefined, {
        env: { PROJECTS_PARENT_SESSION: 'claude-code:sess-orch' },
        api,
      })
    ).toBe('agex_new')
  })

  it('keeps the flag and execution env ahead of the parent session', async () => {
    const env = {
      PROJECTS_PARENT_SESSION: 'agex_from_hook',
      PROJECTS_EXECUTION_ID: 'agex_managed',
    }
    expect(
      await resolveCallingExecutionId(home, 'agex_flag', { env, api: null })
    ).toBe('agex_flag')
    expect(
      await resolveCallingExecutionId(home, undefined, { env, api: null })
    ).toBe('agex_managed')
    expect(
      await resolveCallingExecutionId(home, undefined, {
        env: { PROJECTS_PARENT_SESSION: 'agex_from_hook' },
        api: null,
      })
    ).toBe('agex_from_hook')
  })
})

describe('resolveCallingExecutionId (PROJ-208)', () => {
  it('prefers the hooked session over a stale inherited PROJECTS_EXECUTION_ID', async () => {
    await writeState(home, 'sess-orch', {
      harness: 'claude-code',
      sessionId: 'agex_real',
    })
    const api = {
      sessionLookup: vi.fn(async () => ({
        status: 'found' as const,
        session: live('agex_real'),
      })),
      liveSessions: vi.fn(),
    }
    const env = {
      PROJECTS_EXECUTION_ID: 'agex_stale',
      PROJECTS_PARENT_SESSION: 'claude-code:sess-orch',
    }
    expect(await resolveCallingExecutionId(home, undefined, { env, api })).toBe(
      'agex_real'
    )
    expect(
      await resolveCallingExecutionId(home, undefined, {
        env: { ...env, PROJECTS_PARENT_EXECUTION_ID: 'agex_explicit' },
        api,
      })
    ).toBe('agex_explicit')
  })

  it('falls back to the execution env when the hooked ref resolves nowhere', async () => {
    expect(
      await resolveCallingExecutionId(home, undefined, {
        env: {
          PROJECTS_EXECUTION_ID: 'agex_managed',
          PROJECTS_PARENT_SESSION: 'claude-code:unknown',
        },
        api: null,
      })
    ).toBe('agex_managed')
  })
})

describe('resumeEnv (PROJ-210)', () => {
  it('drops the caller lineage and sets the recorded parent', () => {
    const env = resumeEnv(
      {
        PATH: '/bin',
        PROJECTS_EXECUTION_ID: 'agex_caller',
        PROJECTS_PARENT_SESSION: 'claude-code:caller',
        PROJECTS_PARENT_EXECUTION_ID: 'agex_caller_parent',
      },
      'agex_recorded'
    )
    expect(env).toEqual({
      PATH: '/bin',
      PROJECTS_PARENT_SESSION: 'agex_recorded',
    })
    expect(
      resumeEnv({ PROJECTS_PARENT_SESSION: 'claude-code:x' }, null)
    ).toEqual({})
  })
})
