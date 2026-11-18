import { describe, expect, it } from 'vitest'
import { executionStatusForEndedRuntime } from '../delivery.repository.js'

describe('executionStatusForEndedRuntime', () => {
  it('closes a queued launch that failed to start or was lost', () => {
    expect(executionStatusForEndedRuntime('startup_failed', 'queued')).toBe('interrupted')
    expect(executionStatusForEndedRuntime('lost', 'queued')).toBe('interrupted')
    expect(executionStatusForEndedRuntime('cancelled', 'queued')).toBe('canceled')
  })
  it('fails a running execution whose start failed and interrupts a lost one', () => {
    expect(executionStatusForEndedRuntime('startup_failed', 'running')).toBe('failed')
    expect(executionStatusForEndedRuntime('lost', 'running')).toBe('interrupted')
  })
  it('leaves exited runtimes and finished executions alone', () => {
    expect(executionStatusForEndedRuntime('exited', 'running')).toBeNull()
    expect(executionStatusForEndedRuntime('lost', 'completed')).toBeNull()
    expect(executionStatusForEndedRuntime('running', 'queued')).toBeNull()
  })
})
