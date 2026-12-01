import { describe, expect, it } from 'vitest'
import {
  classifyWorkerEnd,
  dropPartialFirstLine,
  extractTerminalFailure,
  isEight76RefusalLine,
} from './end-reason.js'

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
        aggregated_output: 'EACCES: permission denied, open /workspace/x 403',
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
      expect(end.modelError).toBe(true)
      expect(end.detail).toContain('not supported')
    })
  })

  describe('model rejection classification', () => {
    it.each([
      [
        'codex structured model_not_found',
        'ERROR: {"type":"error","status":400,"error":{"message":"The model is not supported when using Codex with a ChatGPT account.","code":"model_not_found"}}\n',
      ],
      [
        'codex exec --json detail',
        '{"type":"error","message":"{\\"detail\\":\\"The \'gpt-99\' model is not supported when using Codex with a ChatGPT account.\\"}"}\n',
      ],
      [
        'claude stream-json result',
        '{"type":"result","subtype":"success","is_error":true,"result":"There\'s an issue with the selected model (claude-bogus). It may not exist or you may not have access to it."}\n',
      ],
      [
        'claude Anthropic 404',
        'API Error: 404 {"type":"error","error":{"type":"not_found_error","message":"model: claude-bogus-99"}}\n',
      ],
      [
        'agy unknown model',
        'Error: unknown model "gemini-99". Run \'agy models\' to see available models.\n',
      ],
      [
        'agy AGY_ERROR not found',
        'AGY_ERROR: {"short_error":"NOT_FOUND (code 404): Model \'gemini-99-high\' was not found"}\n',
      ],
    ])('marks modelError on failed exit for %s', (_name, outputTail) => {
      const end = classifyWorkerEnd({ ...base, outputTail })
      expect(end.outcome).toBe('failed')
      expect(end.reason).toBe('crashed')
      expect(end.modelError).toBe(true)
    })

    it('rejects false positives: data model not found, capacity, quota naming a model, and exit 0', () => {
      const dataModel = classifyWorkerEnd({
        ...base,
        outputTail: 'Error: data model not found\n',
      })
      expect(dataModel.modelError).toBeFalsy()
      expect(dataModel.reason).toBe('crashed')

      const capacity = classifyWorkerEnd({
        ...base,
        outputTail:
          'Model claude-sonnet-5-5 is temporarily unavailable due to high demand\n',
      })
      expect(capacity.modelError).toBeFalsy()
      expect(capacity.reason).toBe('crashed')

      const quotaForModel = classifyWorkerEnd({
        ...base,
        outputTail: "You've hit your usage limit for gpt-6.2-sol\n",
      })
      expect(quotaForModel.modelError).toBeFalsy()
      expect(quotaForModel.reason).toBe('usage-limit')

      const quotaPlusModelWording = classifyWorkerEnd({
        ...base,
        outputTail:
          "You've hit your usage limit for gpt-6.2-sol; the model is not supported on your current tier.\n",
      })
      expect(quotaPlusModelWording.modelError).toBeFalsy()
      expect(quotaPlusModelWording.reason).toBe('usage-limit')

      const authPlusModelWording = classifyWorkerEnd({
        ...base,
        outputTail:
          'Authentication failed. Please run /login. Unknown model claude-sonnet-5-5.\n',
      })
      expect(authPlusModelWording.modelError).toBeFalsy()
      expect(authPlusModelWording.reason).toBe('auth')

      const cleanExit = classifyWorkerEnd({
        ...base,
        exitCode: 0,
        outputTail:
          '{"type":"error","status":400,"error":{"message":"The model is not supported.","code":"model_not_found"}}\n',
      })
      expect(cleanExit.modelError).toBeFalsy()
      expect(cleanExit.outcome).toBe('completed')
      expect(cleanExit.reason).toBe('exited-without-report')
    })
  })

  describe('extractTerminalFailure live mode', () => {
    it('ignores prefixed stderr JSON errors and normal non-terminal JSON events while alive', () => {
      const liveTail = [
        JSON.stringify({ type: 'thread.started', thread_id: 'th_1' }),
        JSON.stringify({ type: 'turn.started' }),
        'ERROR: {"error":{"message":"unexpected status 401 Unauthorized"}}',
        JSON.stringify({
          type: 'item.completed',
          item: { id: 'item_1', type: 'mcp_tool_call', status: 'completed' },
        }),
      ].join('\n')

      expect(
        extractTerminalFailure(liveTail, false, { alive: true })
      ).toBeNull()
      const rmcp =
        '2026-11-22T19:31:05.123Z ERROR rmcp::transport::worker: worker quit with fatal: Client(reqwest::Error { kind: Status(401) })'
      expect(extractTerminalFailure(rmcp, false, { alive: true })).toBeNull()
      expect(
        extractTerminalFailure('ERROR codex_core::mcp: Auth required', false, {
          alive: true,
        })
      ).toBeNull()
      expect(
        extractTerminalFailure('not logged in', false, { alive: true })
      ).not.toBeNull()
      expect(
        extractTerminalFailure('not logged in', false, {
          alive: true,
          sawEvent: true,
        })
      ).toBeNull()
      expect(dropPartialFirstLine('cut"}\n{"a":1}\n')).toBe('{"a":1}\n')
      expect(dropPartialFirstLine('only a cut line')).toBe('')
      expect(
        extractTerminalFailure(liveTail, true, { alive: false })
      ).toMatchObject({
        message: 'unexpected status 401 Unauthorized',
        fromHarnessEvent: true,
      })
    })

    it('ignores plain-text lines while alive once a JSON event was seen', () => {
      expect(
        extractTerminalFailure(
          [
            JSON.stringify({ type: 'thread.started', thread_id: 'th_1' }),
            'Error: 401 Unauthorized',
          ].join('\n'),
          false,
          { alive: true }
        )
      ).toBeNull()
    })

    it('counts a plain login line while alive before any JSON event', () => {
      expect(
        extractTerminalFailure(
          'Not logged in. Please run codex login.\n',
          false,
          { alive: true }
        )
      ).toMatchObject({
        message: 'Not logged in. Please run codex login.',
        fromHarnessEvent: false,
      })
    })

    it('extracts a real terminal harness failure event while alive', () => {
      const turnFailed = [
        JSON.stringify({ type: 'thread.started', thread_id: 'th_1' }),
        JSON.stringify({
          type: 'turn.failed',
          error: { message: 'unexpected status 401 Unauthorized' },
        }),
      ].join('\n')

      expect(
        extractTerminalFailure(turnFailed, false, { alive: true })
      ).toMatchObject({
        message: 'unexpected status 401 Unauthorized',
        fromHarnessEvent: true,
      })
    })

    it('extracts a rejected Claude rate_limit_event with resetsAt, ignores allowed events, and clears on later success', () => {
      const rejected = [
        JSON.stringify({ type: 'system', subtype: 'init', session_id: 's1' }),
        JSON.stringify({
          type: 'rate_limit_event',
          rate_limit_info: { status: 'rejected', resetsAt: 1800000000 },
        }),
      ].join('\n')
      expect(
        extractTerminalFailure(rejected, false, { alive: true })
      ).toMatchObject({
        fromHarnessEvent: true,
        message: expect.stringContaining('usage limit reached'),
      })

      const allowed = [
        JSON.stringify({ type: 'system', subtype: 'init', session_id: 's1' }),
        JSON.stringify({
          type: 'rate_limit_event',
          rate_limit_info: { status: 'allowed', resetsAt: 1800000000 },
        }),
      ].join('\n')
      expect(extractTerminalFailure(allowed, false, { alive: true })).toBeNull()

      const recovered = [
        rejected,
        JSON.stringify({ type: 'result', subtype: 'success', is_error: false }),
      ].join('\n')
      expect(
        extractTerminalFailure(recovered, false, { alive: true })
      ).toBeNull()
    })
  })
})

describe('isEight76RefusalLine', () => {
  it('recognises 876 refusal lines', () => {
    for (const line of [
      '876-projects MCP error: HTTP 401 Unauthorized (projects/unauthorized)',
      'MCP server 876-projects: 403 forbidden',
      'delegated credential cannot perform this operation',
      'eight76 run: observer registration failed: 429',
    ])
      expect(isEight76RefusalLine(line), line).toBe(true)
  })

  it('does not hide harness failures that merely mention the 876-projects path or eight76 binary', () => {
    for (const line of [
      'Error: permission denied: /workspace/876-projects/plans/x.md',
      'EACCES: permission denied, open /workspace/wt/876-projects/file',
      'Claude usage limit reached, resets at 5pm. cwd=/workspace/876-projects',
      '/usr/local/bin/eight76 child: 429 usage limit reached',
    ])
      expect(isEight76RefusalLine(line), line).toBe(false)
  })

  it('still classifies a harness permission failure that names the repo path', () => {
    const end = classifyWorkerEnd({
      ...base,
      outputTail: 'Error: permission denied: /workspace/876-projects/a.md',
    })
    expect(end.reason).toBe('permission-denied')
  })
})
