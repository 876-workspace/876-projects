import { describe, expect, it } from 'vitest'

import { classifyExit, type ExitFacts } from './classify.js'
import {
  classifiedEndReason,
  formatWorkerEnd,
  workerEndReason,
} from './exit-reasons.js'

const facts = (over: Partial<ExitFacts>): ExitFacts => ({
  exitCode: 0,
  signal: null,
  exitKnown: true,
  connected: true,
  managed: true,
  worked: true,
  outputTail: '',
  reportResult: null,
  maxRuntimeMs: null,
  cause: 'exit',
  detail: null,
  ...over,
})

const reasonOf = (over: Partial<ExitFacts>) =>
  classifiedEndReason(classifyExit(facts(over)))

describe('worker end reasons', () => {
  it('exit 0 with a final report is completed', () => {
    expect(reasonOf({ reportResult: 'completed' })).toBe('completed')
  })
  it('exit 0 without a report is exited-without-report', () => {
    expect(reasonOf({})).toBe('exited-without-report')
  })
  it('a usage-limit message is quota', () => {
    expect(
      reasonOf({
        exitCode: 1,
        outputTail: "You've hit your usage limit. Try again later.",
        launch: { harness: 'codex', account: 'a', model: 'gpt-6.2-sol' },
      })
    ).toBe('quota')
  })
  it('a refused model is invalid-model', () => {
    expect(
      workerEndReason({
        endReason: 'crashed',
        endDetail: 'Error: unknown model "x"',
      })
    ).toBe('invalid-model')
    expect(workerEndReason({ endReason: 'crashed', modelError: true })).toBe(
      'invalid-model'
    )
  })
  it('a signed-out harness is auth', () => {
    expect(workerEndReason({ endReason: 'auth' })).toBe('auth')
  })
  it('eight76 cancel is cancelled', () => {
    expect(
      reasonOf({ cause: 'cancelled', exitCode: null, signal: 'SIGTERM' })
    ).toBe('cancelled')
  })
  it('a kernel OOM kill is oom', () => {
    expect(
      reasonOf({ exitCode: null, signal: 'SIGKILL', oomKilled: true })
    ).toBe('oom')
  })
  it('any other non-zero exit or signal is crash', () => {
    expect(reasonOf({ exitCode: 2 })).toBe('crash')
    expect(reasonOf({ exitCode: null, signal: 'SIGSEGV' })).toBe('crash')
  })
})

describe('wait exit codes', () => {
  it('names the reset time for quota', () => {
    expect(formatWorkerEnd('quota', { resetAt: 1_800_000_000 })).toContain(
      '2027-01-15'
    )
  })
})
