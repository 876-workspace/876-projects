import { describe, expect, it, vi } from 'vitest'
import { buildAttachCandidate, runGuard, type GuardBrokerPort } from './guard'

function broker(overrides: Partial<GuardBrokerPort> = {}): GuardBrokerPort & {
  calls: string[]
} {
  const calls: string[] = []
  return {
    calls,
    mirrorTodos: vi.fn(async () => {
      calls.push('mirrorTodos')
      return { accepted: true }
    }),
    guardSeen: vi.fn(async () => {
      calls.push('guardSeen')
      return { proven: true }
    }),
    attach: vi.fn(async () => {
      calls.push('attach')
      return { attached: true, recipe: false }
    }),
    check: vi.fn(async () => {
      calls.push('check')
      return { admitted: true, state: 'admitted', reasonCode: null }
    }),
    heal: vi.fn(async () => {
      calls.push('heal')
      return { admitted: true, state: 'admitted', reasonCode: null }
    }),
    ...overrides,
  }
}

const PRETOOLUSE = JSON.stringify({
  session_id: 'thr_123',
  hook_event_name: 'PreToolUse',
  tool_name: 'apply_patch',
  tool_input: { command: 'x' },
  tool_use_id: 'call_1',
})

const SESSION_START = JSON.stringify({
  session_id: 'thr_123',
  hook_event_name: 'SessionStart',
})

describe('runGuard', () => {
  it('allows admitted mutating calls after proving the canary', async () => {
    const port = broker()
    const output = await runGuard({
      mode: 'pretooluse',
      harnessId: 'codex',
      stdin: PRETOOLUSE,
      broker: port,
    })
    expect(output).toEqual({ exitCode: 0, stdout: '', stderr: '' })
    expect(port.calls).toEqual(['guardSeen', 'check'])
  })

  it('allows reads without admission but still checks the broker', async () => {
    const port = broker({
      check: vi.fn(async () => ({
        admitted: false,
        state: 'repair_required',
        reasonCode: 'observer-degraded',
      })),
    })
    const output = await runGuard({
      mode: 'pretooluse',
      harnessId: 'codex',
      stdin: JSON.stringify({
        session_id: 'thr_123',
        hook_event_name: 'PreToolUse',
        tool_name: 'update_plan',
        tool_input: {},
        tool_use_id: 'call_2',
      }),
      broker: port,
    })
    expect(output.exitCode).toBe(0)
    expect(port.check).toHaveBeenCalledOnce()
  })

  it('holds a mutating call through heal and releases it on repair', async () => {
    let healed = false
    const port = broker({
      check: vi.fn(async () => ({
        admitted: false,
        state: 'repair_required',
        reasonCode: 'observer-degraded',
      })),
      heal: vi.fn(async () => {
        if (!healed) {
          healed = true
          return {
            admitted: false,
            state: 'repair_required',
            reasonCode: 'observer-degraded',
          }
        }
        return { admitted: true, state: 'admitted', reasonCode: null }
      }),
    })
    const output = await runGuard({
      mode: 'pretooluse',
      harnessId: 'codex',
      stdin: PRETOOLUSE,
      broker: port,
      sleep: async () => {},
      policy: { holdMaxMs: 1000 },
    })
    expect(output.exitCode).toBe(0)
    expect(port.heal).toHaveBeenCalled()
  })

  it('denies with a factual reason when the hold window expires', async () => {
    const port = broker({
      check: vi.fn(async () => ({
        admitted: false,
        state: 'repair_required',
        reasonCode: 'observer-not-attached',
      })),
      heal: vi.fn(async () => ({
        admitted: false,
        state: 'repair_required',
        reasonCode: 'observer-not-attached',
      })),
    })
    const output = await runGuard({
      mode: 'pretooluse',
      harnessId: 'codex',
      stdin: PRETOOLUSE,
      broker: port,
      sleep: async () => {},
      policy: { holdMaxMs: 0 },
    })
    expect(output.exitCode).toBe(2)
    expect(output.stdout).toBe('')
    expect(output.stderr).toContain('repair_required (observer-not-attached)')
    expect(output.stderr).toContain('Allowed now: reads and 876 repair tools')
    expect(output.stderr.length).toBeLessThanOrEqual(600)
  })

  it('denies every internal failure on a mutating call', async () => {
    const cases: Array<{
      name: string
      stdin: string
      harnessId: string
      broker: GuardBrokerPort
    }> = [
      {
        name: 'malformed stdin',
        stdin: '{nope',
        harnessId: 'codex',
        broker: broker(),
      },
      {
        name: 'unknown harness',
        stdin: PRETOOLUSE,
        harnessId: 'cursor',
        broker: broker(),
      },
      {
        name: 'unparseable payload',
        stdin: JSON.stringify({ hello: 'world' }),
        harnessId: 'codex',
        broker: broker(),
      },
      {
        name: 'canary failure',
        stdin: PRETOOLUSE,
        harnessId: 'codex',
        broker: broker({
          guardSeen: vi.fn(async () => {
            throw new Error('broker down')
          }),
        }),
      },
      {
        name: 'check failure',
        stdin: PRETOOLUSE,
        harnessId: 'codex',
        broker: broker({
          check: vi.fn(async () => {
            throw new Error('broker down')
          }),
        }),
      },
      {
        name: 'heal failure',
        stdin: PRETOOLUSE,
        harnessId: 'codex',
        broker: broker({
          check: vi.fn(async () => ({
            admitted: false,
            state: 'repair_required',
            reasonCode: 'observer-degraded',
          })),
          heal: vi.fn(async () => {
            throw new Error('broker down')
          }),
        }),
      },
    ]
    for (const failure of cases) {
      const output = await runGuard({
        mode: 'pretooluse',
        harnessId: failure.harnessId,
        stdin: failure.stdin,
        broker: failure.broker,
        sleep: async () => {},
        policy: { holdMaxMs: 0 },
      })
      expect(output.exitCode, failure.name).toBe(2)
      expect(output.stdout, failure.name).toBe('')
      expect(output.stderr.length, failure.name).toBeGreaterThan(0)
    }
  })

  it('never blocks session start, even with no broker', async () => {
    const port = broker({
      guardSeen: vi.fn(async () => {
        throw new Error('broker down')
      }),
    })
    const output = await runGuard({
      mode: 'session-start',
      harnessId: 'codex',
      stdin: SESSION_START,
      broker: port,
    })
    expect(output).toEqual({ exitCode: 0, stdout: '', stderr: '' })
  })

  it('self-attaches on session start without ever blocking', async () => {
    const port = broker()
    const candidate = buildAttachCandidate(
      'codex',
      JSON.stringify({
        session_id: 'thr_123',
        hook_event_name: 'SessionStart',
        transcript_path: '/tmp/rollout.jsonl',
      }),
      {
        PROJECTS_ORGANIZATION_ID: 'org_1',
        PROJECTS_PROJECT_ID: 'prj_1',
        PROJECTS_RUN_ID: 'imprun_1',
        PROJECTS_EXECUTION_ID: 'agex_1',
        PROJECTS_HARNESS_SESSION_ID: 'hses_1',
        PROJECTS_OBSERVER_ID: 'rtobs_1',
        PROJECTS_OBSERVER_INCARNATION: 'inc_1',
        PROJECTS_CAPABILITY_REVISION: '7',
        PROJECTS_OBSERVER_CREDENTIAL: 'cred_1',
      },
      4242
    )
    const output = await runGuard({
      mode: 'session-start',
      harnessId: 'codex',
      stdin: SESSION_START,
      broker: port,
      attach: candidate,
    })
    expect(output).toEqual({ exitCode: 0, stdout: '', stderr: '' })
    expect(port.attach).toHaveBeenCalledWith({
      harness: 'codex',
      sessionId: 'thr_123',
      transcriptPath: '/tmp/rollout.jsonl',
      reporterPid: 4242,
      ids: {
        organizationId: 'org_1',
        projectId: 'prj_1',
        runId: 'imprun_1',
        executionId: 'agex_1',
        harnessSessionId: 'hses_1',
        harnessKey: 'codex',
        observerId: 'rtobs_1',
        observerIncarnation: 'inc_1',
        capabilityRevision: 7,
      },
      credential: 'cred_1',
    })

    const failing = broker({
      attach: vi.fn(async () => {
        throw new Error('broker down')
      }),
    })
    const allowed = await runGuard({
      mode: 'session-start',
      harnessId: 'codex',
      stdin: SESSION_START,
      broker: failing,
      attach: candidate,
    })
    expect(allowed).toEqual({ exitCode: 0, stdout: '', stderr: '' })
  })

  it('harvests worker fallbacks and survives garbage input', async () => {
    const candidate = buildAttachCandidate(
      'muse-code',
      'not json',
      {
        PROJECTS_WORKER_PROJECT_ID: 'prj_w',
        PROJECTS_WORKER_RUN_ID: 'run_w',
        PROJECTS_CAPABILITY_REVISION: 'nope',
      },
      99
    )
    expect(candidate).toMatchObject({
      transcriptPath: null,
      reporterPid: 99,
      ids: {
        projectId: 'prj_w',
        runId: 'run_w',
        harnessKey: 'muse-code',
        capabilityRevision: undefined,
      },
      credential: null,
    })
  })

  it('mirrors todos without ever blocking', async () => {
    const port = broker()
    const output = await runGuard({
      mode: 'mirror-todos',
      harnessId: 'codex',
      stdin: JSON.stringify({
        session_id: 'thr_123',
        hook_event_name: 'PostToolUse',
        tool_name: 'update_plan',
        tool_input: { plan: [{ step: 'A', status: 'pending' }] },
        tool_use_id: 'call_1',
      }),
      broker: port,
    })
    expect(output).toEqual({ exitCode: 0, stdout: '', stderr: '' })
    expect(port.mirrorTodos).toHaveBeenCalledWith({
      harness: 'codex',
      sessionId: 'thr_123',
      extraction: {
        kind: 'full-list',
        items: [{ text: 'A', status: 'pending' }],
      },
    })
  })

  it('mirror mode allows through broker outages and garbage', async () => {
    const failing = broker({
      mirrorTodos: vi.fn(async () => {
        throw new Error('broker down')
      }),
    })
    for (const stdin of [
      '{malformed',
      JSON.stringify({ hello: 'world' }),
      JSON.stringify({
        session_id: 'thr_123',
        hook_event_name: 'PostToolUse',
        tool_name: 'Bash',
        tool_input: {},
      }),
    ]) {
      const output = await runGuard({
        mode: 'mirror-todos',
        harnessId: 'codex',
        stdin,
        broker: failing,
      })
      expect(output.exitCode).toBe(0)
    }
    const output = await runGuard({
      mode: 'mirror-todos',
      harnessId: 'codex',
      stdin: JSON.stringify({
        session_id: 'thr_123',
        hook_event_name: 'PostToolUse',
        tool_name: 'update_plan',
        tool_input: { plan: [{ step: 'A', status: 'pending' }] },
      }),
      broker: failing,
    })
    expect(output.exitCode).toBe(0)
  })

  it('denies on its own deadline when the broker hangs', async () => {
    const port = broker({
      check: vi.fn(async (): Promise<never> => new Promise<never>(() => {})),
    })
    const output = await runGuard({
      mode: 'pretooluse',
      harnessId: 'codex',
      stdin: PRETOOLUSE,
      broker: port,
      policy: { totalBudgetMs: 50 },
    })
    expect(output.exitCode).toBe(2)
    expect(output.stderr).toContain('timed out')
  }, 5000)
})
