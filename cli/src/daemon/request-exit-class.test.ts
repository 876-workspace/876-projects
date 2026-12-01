import { describe, expect, it } from 'vitest'

import { requestExitClass } from './request-exit-class.js'

const base = {
  cause: 'exit' as const,
  signal: null,
  exitKnown: true,
  oomKilled: false,
}
const of = (endClass: string, runtimeStatus = 'exited') =>
  ({ endClass, runtimeStatus }) as never

describe('requestExitClass', () => {
  it('names each way a process can end', () => {
    expect(requestExitClass({ ...base, classification: of('ok') })).toBe('completed')
    expect(requestExitClass({ ...base, classification: of('crash') })).toBe('failed')
    expect(requestExitClass({ ...base, classification: of('quota') })).toBe('quota')
    expect(requestExitClass({ ...base, classification: of('auth') })).toBe('auth')
    expect(requestExitClass({ ...base, classification: of('oom') })).toBe('oom')
    expect(
      requestExitClass({ ...base, cause: 'cancelled', classification: of('killed', 'cancelled') })
    ).toBe('cancelled')
    expect(
      requestExitClass({ ...base, cause: 'lost', classification: of('crash', 'lost') })
    ).toBe('machine-lost')
    expect(
      requestExitClass({ ...base, signal: 'SIGKILL', classification: of('killed') })
    ).toBe('external-kill')
    expect(
      requestExitClass({ ...base, exitKnown: false, classification: of('crash') })
    ).toBe('unknown')
  })

  it('never reads an out-of-memory kill as quota', () => {
    // The harness output of a worker the kernel killed can still quote an earlier limit message.
    expect(
      requestExitClass({ ...base, oomKilled: true, classification: of('quota') })
    ).toBe('oom')
    expect(
      requestExitClass({
        ...base,
        oomKilled: true,
        signal: 'SIGKILL',
        classification: of('killed'),
      })
    ).toBe('oom')
  })
})
