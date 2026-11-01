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
    [
      'startup timeout',
      { startupTimedOut: true, signal: 'SIGTERM' },
      'startup-timeout',
    ],
    ['launch timeout', { timedOut: true, signal: 'SIGTERM' }, 'timed-out'],
    ['non-zero exit, no clue', { exitCode: 2 }, 'crashed'],
    ['segfault', { exitCode: null, signal: 'SIGSEGV' }, 'crashed'],
    ['sigterm', { exitCode: null, signal: 'SIGTERM' }, 'canceled'],
    ['clean exit, no report', { exitCode: 0 }, 'exited-without-report'],
    [
      'plain codex exec stderr, non-zero exit',
      {
        outputTail:
          "tool output\nERROR: You've hit your usage limit. Try again at 9:41 PM.\n",
      },
      'usage-limit',
    ],
    [
      'plain http status line',
      {
        outputTail: 'request failed\nstream error: HTTP 429 Too Many Requests',
      },
      'usage-limit',
    ],
  ])('%s', (_name, patch, reason) => {
    expect(classifyWorkerEnd({ ...base, ...patch }).reason).toBe(reason)
  })

  it('maps outcomes', () => {
    // A clean exit with no report is not a failure.
    expect(classifyWorkerEnd({ ...base, exitCode: 0 })).toEqual({
      outcome: 'completed',
      reason: 'exited-without-report',
      detail: 'The worker exited without filing a report.',
    })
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

  describe('terminal events only', () => {
    const toolError = JSON.stringify({
      type: 'item.completed',
      item: {
        type: 'command_execution',
        aggregated_output: 'EACCES: permission denied, open /root/x 403',
        exit_code: 1,
      },
    })
    const retried = JSON.stringify({
      type: 'error',
      message: 'stream error: 429 Too Many Requests, retrying 1/5',
    })
    const turnDone = JSON.stringify({ type: 'turn.completed' })
    it('ignores benign tool errors earlier in the tail', () => {
      const end = classifyWorkerEnd({
        ...base,
        outputTail: [
          toolError,
          JSON.stringify({ type: 'result', status: 'success' }),
        ].join('\n'),
      })
      expect(end.reason).toBe('crashed')
    })
    it('ignores a transient error that a later turn superseded', () => {
      const end = classifyWorkerEnd({
        ...base,
        outputTail: [retried, turnDone].join('\n'),
      })
      expect(end.reason).toBe('crashed')
    })
    it('uses the last terminal error: turn.failed', () => {
      const end = classifyWorkerEnd({
        ...base,
        outputTail: [
          toolError,
          JSON.stringify({
            type: 'turn.failed',
            error: { message: 'unexpected status 401 Unauthorized' },
          }),
        ].join('\n'),
      })
      expect(end.reason).toBe('auth')
    })
    it('does not read bare numbers or rate-limit words in plain tool output', () => {
      const end = classifyWorkerEnd({
        ...base,
        outputTail:
          'ran 429 tests\nfixed the 403 route and EACCES handling\nrate-limit docs updated\nFAIL one test',
      })
      expect(end.reason).toBe('crashed')
    })
    it('does not read plain text when the process exited cleanly', () => {
      expect(
        classifyWorkerEnd({
          ...base,
          exitCode: 0,
          outputTail: 'discussed the usage limit design\n',
        }).reason
      ).toBe('exited-without-report')
    })
  })

  describe('reports outrank output text', () => {
    const limitText = 'You have hit your usage limit.'
    it('clean exit with a partial report is handed off', () => {
      expect(
        classifyWorkerEnd({
          ...base,
          exitCode: 0,
          reportResult: 'partial',
          outputTail: limitText,
        })
      ).toMatchObject({ outcome: 'handed_off', reason: null })
    })
    it('clean exit with a failed report is failed without a text reason', () => {
      expect(
        classifyWorkerEnd({
          ...base,
          exitCode: 0,
          reportResult: 'failed',
          outputTail: limitText,
        })
      ).toMatchObject({ outcome: 'failed', reason: null })
    })
    it('a completed report is completed whatever the exit code', () => {
      expect(
        classifyWorkerEnd({ ...base, exitCode: 1, reportResult: 'completed' })
      ).toMatchObject({ outcome: 'completed', reason: 'completed' })
      expect(
        classifyWorkerEnd({
          ...base,
          exitCode: null,
          signal: 'SIGTERM',
          reportResult: 'completed',
        }).outcome
      ).toBe('completed')
    })
  })

  // Verbatim failure text captured from real runs on 2026-10-31.
  describe('real harness failure text', () => {
    it.each([
      [
        'Antigravity quota',
        'error: Individual quota reached. Please upgrade your subscription to increase your limits. Resets in 161h44m41s.\nAGY_ERROR: {"short_error":"RESOURCE_EXHAUSTED (code 429): Individual quota reached."}\n',
        'usage-limit',
      ],
      [
        'Command Code daily limit',
        "Error: You've reached today's limit on Ling 3.1 Flash 1019. Resets in 15m (Sun 12:00 AM).\nRun /model to pick another model.\n",
        'usage-limit',
      ],
      [
        'OpenRouter credits',
        'AI.Error: This request requires more credits, or fewer max_tokens. You requested up to 131072 tokens, but can only afford 79846.\n',
        'usage-limit',
      ],
      [
        'OpenCode free limit',
        'AI.Error: Free usage limit reached. Free models work in OpenCode\n',
        'usage-limit',
      ],
      [
        'Command Code login',
        'Error: Authentication failed. Please run "cmd login" first.\n',
        'auth',
      ],
    ])('classifies %s', (_name, outputTail, reason) => {
      expect(classifyWorkerEnd({ ...base, outputTail }).reason).toBe(reason)
    })

    it('keeps the cause when a failure matches no known category', () => {
      const end = classifyWorkerEnd({
        ...base,
        outputTail:
          'ERROR: {"type":"error","status":400,"error":{"message":"The model is not supported when using Codex with a ChatGPT account.","code":"model_not_found"}}\n',
      })
      expect(end.reason).toBe('crashed')
      expect(end.detail).toContain('not supported')
    })
  })
})
