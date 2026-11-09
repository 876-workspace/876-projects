import { describe, expect, it } from 'vitest'

import { classifyExit, type ExitFacts } from './classify.js'

const facts = (change: Partial<ExitFacts>): ExitFacts => ({
  exitCode: 0,
  signal: null,
  exitKnown: true,
  connected: true,
  managed: true,
  outputTail: '',
  reportResult: null,
  maxRuntimeMs: null,
  cause: 'exit',
  detail: null,
  ...change,
})

describe('classifyExit', () => {
  it('classifies a clean exit without a report as exited-without-report', () => {
    expect(classifyExit(facts({}))).toMatchObject({
      runtimeStatus: 'exited',
      endReason: 'exited-without-report',
      outcome: 'completed',
    })
  })

  it('treats an unobserved exit as a clean one', () => {
    expect(
      classifyExit(facts({ exitKnown: false, exitCode: null, managed: false }))
    ).toMatchObject({ endReason: 'exited-without-report' })
  })

  it('reuses the worker end classification for usage limits', () => {
    expect(
      classifyExit(
        facts({
          exitCode: 1,
          outputTail: '{"type":"error","message":"You hit your usage limit"}',
        })
      )
    ).toMatchObject({ endReason: 'usage-limit', outcome: 'failed' })
  })

  it('classifies a kill signal as a crash', () => {
    expect(
      classifyExit(facts({ exitCode: null, signal: 'SIGKILL' }))
    ).toMatchObject({ endReason: 'crashed', endDetail: 'Ended by SIGKILL.' })
  })

  it('reports max-runtime with the limit', () => {
    expect(
      classifyExit(
        facts({ cause: 'max-runtime', maxRuntimeMs: 500, signal: 'SIGTERM' })
      )
    ).toEqual({
      outcome: 'failed',
      runtimeStatus: 'exited',
      endReason: 'max-runtime',
      endDetail: 'killed by maxRuntimeMs after 500 ms',
    })
  })

  it('reports a cancel with its reason', () => {
    expect(
      classifyExit(facts({ cause: 'cancelled', detail: 'wrong Brief' }))
    ).toMatchObject({
      runtimeStatus: 'cancelled',
      endReason: 'canceled',
      endDetail: 'cancelled by orchestrator: wrong Brief',
    })
  })

  it('reports a process that vanished while the daemon was down as lost', () => {
    expect(
      classifyExit(
        facts({
          cause: 'lost',
          detail: 'process ended while the daemon was not running',
        })
      )
    ).toMatchObject({ runtimeStatus: 'lost', endReason: 'lost' })
  })

  it('marks a managed process that never connected as startup_failed', () => {
    expect(classifyExit(facts({ connected: false })).runtimeStatus).toBe(
      'startup_failed'
    )
    expect(
      classifyExit(facts({ connected: false, managed: false })).runtimeStatus
    ).toBe('exited')
  })
})
