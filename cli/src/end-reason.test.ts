import { describe, expect, it } from 'vitest'
import { classifyWorkerEnd } from './end-reason.js'

const base = {
  exitCode: 1,
  signal: null,
  timedOut: false,
  startupTimedOut: false,
  reportResult: null,
  outputTail: '',
}
// Shapes mirror what each harness prints on failure.
const codexUsage = JSON.stringify({
  type: 'task_complete',
  error: {
    message:
      "You've hit your usage limit. Upgrade to Pro or try again at 9:41 PM.",
  },
})
const codexWrapped = JSON.stringify({
  id: '1',
  msg: { type: 'error', message: 'unexpected status 401 Unauthorized' },
})
const antigravity = JSON.stringify({
  type: 'result',
  status: 'error',
  error: 'Individual quota reached for this model.',
})
const claudeRate = 'Claude AI usage limit reached|1761930000'

describe('classifyWorkerEnd', () => {
  it.each([
    ['codex usage limit', { outputTail: `${codexUsage}\n` }, 'usage-limit'],
    [
      'antigravity quota, exit 0',
      { exitCode: 0, outputTail: antigravity },
      'usage-limit',
    ],
    ['claude rate limit text', { outputTail: claudeRate }, 'usage-limit'],
    ['codex wrapped auth error', { outputTail: codexWrapped }, 'auth'],
    [
      'permission denied',
      { outputTail: '{"type":"error","message":"Permission denied: /etc"}' },
      'permission-denied',
    ],
    ['startup timeout', { startupTimedOut: true, signal: 'SIGTERM' }, 'startup-timeout'],
    ['launch timeout', { timedOut: true, signal: 'SIGTERM' }, 'timed-out'],
    ['non-zero exit, no clue', { exitCode: 2 }, 'crashed'],
    ['segfault', { exitCode: null, signal: 'SIGSEGV' }, 'crashed'],
    ['sigterm', { exitCode: null, signal: 'SIGTERM' }, 'canceled'],
    ['clean exit, no report', { exitCode: 0 }, 'exited-without-report'],
  ])('%s', (_name, patch, reason) => {
    expect(classifyWorkerEnd({ ...base, ...patch }).reason).toBe(reason)
  })

  it('maps outcomes', () => {
    expect(classifyWorkerEnd({ ...base, exitCode: 0 }).outcome).toBe('failed')
    expect(
      classifyWorkerEnd({ ...base, signal: 'SIGINT', exitCode: null }).outcome
    ).toBe('cancelled')
    expect(
      classifyWorkerEnd({ ...base, exitCode: 0, reportResult: 'completed' })
    ).toEqual({ outcome: 'completed', reason: 'completed', detail: null })
    expect(
      classifyWorkerEnd({ ...base, exitCode: 0, reportResult: 'partial' })
        .outcome
    ).toBe('handed_off')
  })

  it('keeps a short sanitized sentence, never raw output or secrets', () => {
    const end = classifyWorkerEnd({
      ...base,
      outputTail: JSON.stringify({
        type: 'error',
        message: `usage limit reached sk-abcdefghijklmnopqrstuvwxyz123456 ${'x'.repeat(500)}`,
      }),
    })
    expect(end.detail).not.toContain('sk-abcdefghijklmnop')
    expect(end.detail!.length).toBeLessThanOrEqual(140)
  })

  it('stays honest when output is unrecognised', () => {
    expect(
      classifyWorkerEnd({ ...base, outputTail: 'segmentation noise\n' }).reason
    ).toBe('crashed')
  })
})
