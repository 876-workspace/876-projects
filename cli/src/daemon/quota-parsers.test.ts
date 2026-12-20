import { describe, expect, it } from 'vitest'

import { parseHarnessEnd, type QuotaParseInput } from './quota-parsers.js'
import { classifyExit } from './classify.js'
import { formatEndNotice } from './notices.js'

const zone = 'America/Jamaica' // UTC-5, no daylight saving
const at = (iso: string) => Math.floor(Date.parse(iso) / 1000)
const now = at('2026-11-14T22:30:00-05:00')

const input = (
  harness: string,
  model: string,
  tail: string,
  change: Partial<QuotaParseInput> = {}
): QuotaParseInput => ({
  exitCode: 1,
  signal: null,
  tail,
  launch: { harness, account: null, model },
  now,
  timeZone: zone,
  ...change,
})

describe('parseHarnessEnd', () => {
  it('keeps a live codex worker through tracing 401 warnings and a truncated tail', () => {
    const rmcp =
      '2026-11-22T19:31:05.123Z ERROR rmcp::transport::worker: worker quit with fatal: Client(reqwest::Error { kind: Status(401), url: "https://mcp.vercel.com/" })'
    const cut = 'ut: not logged in xxxxxxxx"}}'
    const live = { exitCode: null, alive: true }
    expect(parseHarnessEnd(input('codex', 'gpt-5.5', rmcp, live)).class).toBe(
      'none'
    )
    expect(
      parseHarnessEnd(
        input('codex', 'gpt-5.5', `${cut}\n${rmcp}`, {
          ...live,
          sawEvent: true,
        })
      ).class
    ).toBe('none')
    expect(
      parseHarnessEnd(input('codex', 'gpt-5.5', 'Error: not logged in', live))
        .class
    ).toBe('auth')
  })

  it('reads a Codex usage limit with its absolute reset in local time', () => {
    const parsed = parseHarnessEnd(
      input(
        'codex',
        'gpt-5.5',
        'ERROR: You’ve hit your usage limit. Upgrade to Plus to continue using Codex (https://chatgpt.com/explore/plus), or try again at Nov 15th 2:08 AM.'
      )
    )
    expect(parsed).toMatchObject({
      class: 'quota',
      bucket: 'codex',
      resetsAt: at('2026-11-15T02:08:00-05:00'),
      windowKind: 'five_hour',
    })
    expect(parsed.evidence).toContain('usage limit')
  })

  it('classifies a gateway 429 as quota instead of auth', () => {
    const parsed = parseHarnessEnd(
      input(
        'codex',
        'deepseek-ai/DeepSeek-V4.1-Flash',
        'ERROR: AI Gateway returned HTTP 429: Token Pass 5-hour window used up. Resets at 2026-11-15T03:30:00Z.'
      )
    )
    expect(parsed).toMatchObject({
      class: 'quota',
      bucket: 'codex',
      resetsAt: at('2026-11-15T03:30:00Z'),
    })
    expect(parsed.evidence).toContain('HTTP 429')
  })

  it('classifies a gateway 403 as quota', () => {
    const parsed = parseHarnessEnd(
      input(
        'codex',
        'deepseek-ai/DeepSeek-V4.1-Flash',
        'ERROR: AI Gateway returned HTTP 403: Token Pass monthly allowance exhausted.'
      )
    )
    expect(parsed).toMatchObject({ class: 'quota', bucket: 'codex' })
  })

  it('classifies a gateway 402 as a route error for that model, not quota', () => {
    const message =
      'ERROR: AI Gateway returned HTTP 402 Payment Required: Token Pass only covers requests served by the token-pass provider'
    const parsed = parseHarnessEnd(input('codex', 'openai/gpt-5.5', message))
    expect(parsed.class).toBe('model')
    expect(parsed.bucket).toBeUndefined()
    expect(parsed.resetsAt).toBeUndefined()
    expect(parsed.evidence).toContain(
      'Token Pass only covers requests served by the token-pass provider'
    )
    // The same words with a 429 or 403 elsewhere stay the spent window and allowance.
    expect(
      parseHarnessEnd(input('codex', 'x', 'ERROR: AI Gateway returned HTTP 429: Token Pass window used up.')).class
    ).toBe('quota')
    expect(
      parseHarnessEnd(input('codex', 'x', 'ERROR: AI Gateway returned HTTP 403: Token Pass monthly allowance exhausted.')).class
    ).toBe('quota')
  })

  it('reads an agy exit 3 AGY_ERROR with a relative reset', () => {
    const parsed = parseHarnessEnd(
      input(
        'agy',
        'claude-sonnet-5-5-high',
        '{"type":"AGY_ERROR","message":"RESOURCE_EXHAUSTED (code 429): Individual quota reached for Claude Sonnet 5.5. Resets in 20h48m"}\n',
        { exitCode: 3 }
      )
    )
    expect(parsed).toMatchObject({
      class: 'quota',
      bucket: 'claude',
      resetsAt: now + 20 * 3600 + 48 * 60,
      windowKind: 'weekly',
      windowInferred: true,
    })
  })

  it('charges the bucket of the model the error names, not the launch model', () => {
    const parsed = parseHarnessEnd(
      input(
        'agy',
        'gemini-4-neon-xhigh',
        '{"type":"AGY_ERROR","message":"RESOURCE_EXHAUSTED (code 429): Individual quota reached for Claude Sonnet 5.5. Resets in 20h48m"}\n',
        { exitCode: 3 }
      )
    )
    expect(parsed).toMatchObject({ class: 'quota', bucket: 'claude' })
    const unnamed = parseHarnessEnd(
      input(
        'agy',
        'gemini-4-neon-xhigh',
        '{"type":"AGY_ERROR","message":"RESOURCE_EXHAUSTED (code 429): Individual quota reached. Resets in 20h48m"}\n',
        { exitCode: 3 }
      )
    )
    expect(unnamed).toMatchObject({ class: 'quota', bucket: 'gemini' })
  })

  it('reads a Claude Code session limit with a zone', () => {
    const parsed = parseHarnessEnd(
      input(
        'claude',
        'claude-sonnet-5-5',
        "You've hit your session limit · resets 3am (America/New_York)\n"
      )
    )
    expect(parsed).toMatchObject({
      class: 'quota',
      bucket: 'claude',
      windowKind: 'five_hour',
      resetsAt: at('2026-11-15T03:00:00-05:00'),
    })
  })

  it('reads a Claude Code weekly limit with a date', () => {
    const parsed = parseHarnessEnd(
      input(
        'claude',
        'claude-opus-5-5',
        "You've hit your weekly limit · resets Nov 19, 4:59pm (UTC)\n"
      )
    )
    expect(parsed).toMatchObject({
      class: 'quota',
      windowKind: 'weekly',
      resetsAt: at('2026-11-19T16:59:00Z'),
    })
  })

  it.each([
    ['codex', 'Error: not logged in. Run codex login.'],
    ['agy', '{"type":"AGY_ERROR","message":"UNAUTHENTICATED: please login"}'],
    ['claude', 'Invalid API key · Please run /login'],
  ])('reads %s auth evidence', (harness, tail) => {
    expect(parseHarnessEnd(input(harness, 'm', tail))).toMatchObject({
      class: 'auth',
    })
  })

  it('does not classify a successful exit or a harness it does not know', () => {
    expect(
      parseHarnessEnd(
        input('codex', 'm', 'You’ve hit your usage limit', { exitCode: 0 })
      ).class
    ).toBe('none')
    expect(parseHarnessEnd(input('opencode', 'm', 'usage limit')).class).toBe(
      'none'
    )
  })

  it('classifies a quota line in a live process during the startup watch', () => {
    expect(
      parseHarnessEnd(
        input(
          'agy',
          'gemini-4-argon-high',
          'AGY_ERROR: RESOURCE_EXHAUSTED (code 429)',
          {
            exitCode: null,
            alive: true,
          }
        )
      )
    ).toMatchObject({ class: 'quota', bucket: 'gemini' })
  })

  describe('live startup watch', () => {
    it('returns none for a codex live tail with a prefixed stderr auth/401 line and normal JSON events', () => {
      const tail = [
        JSON.stringify({ type: 'thread.started', thread_id: 'th_live_1' }),
        JSON.stringify({ type: 'turn.started' }),
        'ERROR: {"error":{"message":"unexpected status 401 Unauthorized"}}',
        JSON.stringify({
          type: 'item.completed',
          item: {
            id: 'item_1',
            type: 'mcp_tool_call',
            server: '876-projects',
            tool: 'projects_context',
            status: 'completed',
          },
        }),
        'ERROR: 401 {"error":{"message":"Unauthorized"}}',
      ].join('\n')

      expect(
        parseHarnessEnd(
          input('codex', 'gpt-6.2-sol', tail, {
            exitCode: null,
            alive: true,
          })
        )
      ).toEqual({ class: 'none', evidence: '' })
    })

    it('returns none for a plain-text unauthorized line after a JSON event on a live tail', () => {
      expect(
        parseHarnessEnd(
          input(
            'codex',
            'gpt-6.2-sol',
            `${JSON.stringify({ type: 'thread.started' })}\nError: 401 Unauthorized\n`,
            { exitCode: null, alive: true }
          )
        )
      ).toEqual({ class: 'none', evidence: '' })
    })

    it('returns auth for a live tail with only a plain login prompt', () => {
      expect(
        parseHarnessEnd(
          input(
            'codex',
            'gpt-6.2-sol',
            'Not logged in. Please run codex login.\n',
            { exitCode: null, alive: true }
          )
        )
      ).toMatchObject({ class: 'auth' })
    })

    it('returns none for Codex MCP client warnings on stderr after JSON events', () => {
      const tail = [
        JSON.stringify({ type: 'thread.started', thread_id: 'th_live_3' }),
        JSON.stringify({ type: 'turn.started' }),
        '2026-11-22T19:31:05.123Z ERROR rmcp::transport::worker: worker quit with fatal: Transport channel closed, when Client(reqwest::Error { kind: Status(401), url: "https://mcp.vercel.com/" })',
        'ERROR codex_core::mcp_connection_manager: MCP client for vercel failed to start: handshaking with MCP server failed: Auth required, when send initialize request',
      ].join('\n')
      expect(
        parseHarnessEnd(
          input('codex', 'gpt-6.2-sol', tail, { exitCode: null, alive: true })
        )
      ).toEqual({ class: 'none', evidence: '' })
    })

    it('returns auth for a live tail whose last terminal event is a real auth failure', () => {
      const tail = [
        JSON.stringify({ type: 'thread.started', thread_id: 'th_live_2' }),
        JSON.stringify({ type: 'turn.started' }),
        JSON.stringify({
          type: 'turn.failed',
          error: { message: 'unexpected status 401 Unauthorized' },
        }),
      ].join('\n')

      expect(
        parseHarnessEnd(
          input('codex', 'gpt-6.2-sol', tail, {
            exitCode: null,
            alive: true,
          })
        )
      ).toEqual({
        class: 'auth',
        evidence: 'unexpected status 401 Unauthorized',
      })
    })
  })

  it.each(['codex', 'agy', 'claude'])(
    'ignores a successful %s terminal event after an earlier quota event',
    (harness) => {
      expect(
        parseHarnessEnd(
          input(
            harness,
            'model',
            '{"type":"AGY_ERROR","message":"RESOURCE_EXHAUSTED (code 429)"}\n{"type":"result","is_error":false,"result":"done"}'
          )
        )
      ).toEqual({ class: 'none', evidence: '' })
    }
  )

  it.each(['codex', 'agy', 'claude'])(
    'does not classify %s tool text or an old plain line',
    (harness) => {
      expect(
        parseHarnessEnd(
          input(
            harness,
            'model',
            '{"type":"tool_result","message":"usage limit, Invalid API key"}'
          )
        )
      ).toEqual({ class: 'none', evidence: '' })
      expect(
        parseHarnessEnd(
          input(harness, 'model', 'usage limit, Invalid API key\n1\n2\n3\n4\n5')
        )
      ).toEqual({ class: 'none', evidence: '' })
    }
  )

  it('uses the same quota classification and parseable notice for every managed harness', () => {
    const tail =
      '{"type":"AGY_ERROR","message":"RESOURCE_EXHAUSTED (code 429): Individual quota reached. Resets in 20h48m"}'
    const classification = classifyExit({
      exitCode: 3,
      signal: null,
      exitKnown: true,
      connected: true,
      managed: true,
      outputTail: tail,
      reportResult: null,
      maxRuntimeMs: null,
      cause: 'exit',
      detail: null,
      now,
      launch: {
        harness: 'agy',
        account: 'agy2',
        model: 'claude-sonnet-5-5-high',
      },
    })
    expect(classification).toMatchObject({
      endClass: 'quota',
      endReason: 'usage-limit',
      quota: { bucket: 'claude', windowKind: 'weekly', windowInferred: true },
    })
    const notice = formatEndNotice({
      classification,
      account: 'agy2',
      bucket: 'claude',
      run: 'run_1',
      machine: 'worker-2',
      cwd: '/work/task',
      changedFiles: 3,
      reportWritten: false,
      outputTail: tail,
    })
    expect(notice).toContain(
      '876-ended: quota account=agy2 bucket=claude window=weekly~ resets='
    )
    expect(notice).toContain(
      'evidence: RESOURCE_EXHAUSTED (code 429): Individual quota reached'
    )
    expect(notice).toContain(
      'work: worktree /work/task (3 files changed), report not written.'
    )
  })

  it('classifies a harness model rejection as a model error rather than auth, quota or a generic crash', () => {
    const tail =
      'ERROR: {"type":"error","status":400,"error":{"message":"The model is not supported when using Codex with a ChatGPT account.","code":"model_not_found"}}'
    expect(parseHarnessEnd(input('codex', 'gpt-99', tail))).toEqual({
      class: 'model',
      evidence:
        'The model is not supported when using Codex with a ChatGPT account.',
    })
    const classification = classifyExit({
      exitCode: 1,
      signal: null,
      exitKnown: true,
      connected: false,
      managed: true,
      outputTail: tail,
      reportResult: null,
      maxRuntimeMs: null,
      cause: 'exit',
      detail: null,
      now,
      launch: { harness: 'codex', account: 'codex', model: 'gpt-99' },
    })
    expect(classification).toMatchObject({
      endReason: 'crashed',
      modelError: true,
      endDetail:
        'The model is not supported when using Codex with a ChatGPT account.',
    })
    const notice = formatEndNotice({
      classification,
      account: 'codex',
      bucket: 'codex',
      run: 'run_1',
      machine: 'worker-2',
      cwd: '/work/task',
      changedFiles: 0,
      reportWritten: false,
      outputTail: '',
    })
    expect(notice).toContain('876-ended: invalid-model account=codex')
    expect(notice).toContain(
      'evidence: The model is not supported when using Codex with a ChatGPT account.'
    )
    expect(notice).toContain('Choose a model the harness supports')
  })

  describe('model rejection precision', () => {
    it.each([
      [
        'codex structured model_not_found',
        'codex',
        'gpt-99',
        'ERROR: {"type":"error","status":400,"error":{"message":"The model is not supported when using Codex with a ChatGPT account.","code":"model_not_found"}}',
        'The model is not supported when using Codex with a ChatGPT account.',
      ],
      [
        'codex exec --json detail wrapper',
        'codex',
        'gpt-99',
        '{"type":"thread.started","thread_id":"th_1"}\n{"type":"error","message":"{\\"detail\\":\\"The \'gpt-99\' model is not supported when using Codex with a ChatGPT account.\\"}"}',
        "The 'gpt-99' model is not supported when using Codex with a ChatGPT account.",
      ],
      [
        'codex turn.failed model does not exist',
        'codex',
        'gpt-99',
        '{"type":"turn.failed","error":{"message":"The model `gpt-99` does not exist or you do not have access to it."}}',
        'The model `gpt-99` does not exist or you do not have access to it.',
      ],
      [
        'claude stream-json selected model issue',
        'claude',
        'claude-bogus',
        '{"type":"system","subtype":"init","session_id":"s1","model":"claude-bogus"}\n{"type":"result","subtype":"success","is_error":true,"result":"There\'s an issue with the selected model (claude-bogus). It may not exist or you may not have access to it. Run --model to pick a different model."}',
        "There's an issue with the selected model (claude-bogus).",
      ],
      [
        'claude plain selected model issue',
        'claude',
        'claude-bogus',
        "There's an issue with the selected model (claude-bogus). It may not exist or you may not have access to it. Run --model to pick a different model.",
        "There's an issue with the selected model (claude-bogus).",
      ],
      [
        'claude Anthropic 404 plain',
        'claude',
        'claude-bogus-99',
        'API Error: 404 {"type":"error","error":{"type":"not_found_error","message":"model: claude-bogus-99"}}',
        'model: claude-bogus-99',
      ],
      [
        'claude Anthropic 404 inside stream-json result',
        'claude',
        'claude-bogus-99',
        '{"type":"result","subtype":"success","is_error":true,"result":"API Error: 404 {\\"type\\":\\"error\\",\\"error\\":{\\"type\\":\\"not_found_error\\",\\"message\\":\\"model: claude-bogus-99\\"}}"}',
        'model: claude-bogus-99',
      ],
      [
        'agy plain unknown model',
        'agy',
        'gemini-99',
        'Error: unknown model "gemini-99". Run \'agy models\' to see available models.',
        'unknown model "gemini-99"',
      ],
      [
        'agy AGY_ERROR prefix not found',
        'agy',
        'gemini-99-high',
        'AGY_ERROR: {"short_error":"NOT_FOUND (code 404): Model \'gemini-99-high\' was not found"}',
        "Model 'gemini-99-high' was not found",
      ],
      [
        'agy AGY_ERROR JSON unsupported model',
        'agy',
        'gemini-99',
        '{"type":"AGY_ERROR","message":"INVALID_ARGUMENT (code 400): Unsupported model: gemini-99"}',
        'Unsupported model: gemini-99',
      ],
    ])(
      'recognizes real rejection text: %s',
      (_name, harness, model, tail, expectedSubstring) => {
        const parsed = parseHarnessEnd(input(harness, model, tail))
        expect(parsed.class).toBe('model')
        expect(parsed.evidence).toContain(expectedSubstring)
      }
    )

    it('does not classify "data model not found" as a model error', () => {
      for (const tail of [
        'data model not found',
        'Error: data model not found in schema registry',
        'FAIL src/model.test.ts\nAssertionError: data model not found',
      ]) {
        expect(parseHarnessEnd(input('codex', 'gpt-6.2-sol', tail)).class).toBe(
          'none'
        )
        const classification = classifyExit({
          exitCode: 1,
          signal: null,
          exitKnown: true,
          connected: true,
          managed: true,
          outputTail: tail,
          reportResult: null,
          maxRuntimeMs: null,
          cause: 'exit',
          detail: null,
          now,
          launch: { harness: 'codex', account: 'codex', model: 'gpt-6.2-sol' },
        })
        expect(classification.modelError).toBeFalsy()
        expect(classification.endReason).toBe('crashed')
      }
    })

    it('does not classify capacity or transient unavailability messages as model errors', () => {
      for (const [harness, model, tail] of [
        [
          'claude',
          'claude-sonnet-5-5',
          'Model claude-sonnet-5-5 is temporarily unavailable due to high demand',
        ],
        [
          'agy',
          'gemini-4-neon-high',
          'No capacity available for model gemini-4-neon-high',
        ],
        [
          'codex',
          'gpt-6.2-sol',
          'The model is not available right now due to capacity',
        ],
        [
          'agy',
          'gemini-4-neon-high',
          '{"type":"AGY_ERROR","message":"UNAVAILABLE (code 503): Model is currently overloaded, try again later"}',
        ],
      ] as const) {
        expect(parseHarnessEnd(input(harness, model, tail)).class).toBe('none')
      }
    })

    it('prefers quota or auth over non-structured model wording when a message names a model', () => {
      expect(
        parseHarnessEnd(
          input(
            'codex',
            'gpt-6.2-sol',
            "You've hit your usage limit for gpt-6.2-sol. Try again later."
          )
        )
      ).toMatchObject({ class: 'quota', bucket: 'codex' })

      expect(
        parseHarnessEnd(
          input(
            'claude',
            'claude-sonnet-5-5',
            "You've hit your usage limit for claude-sonnet-5-5"
          )
        )
      ).toMatchObject({ class: 'quota', bucket: 'claude' })

      expect(
        parseHarnessEnd(
          input(
            'codex',
            'gpt-6.2-sol',
            "You've hit your usage limit for gpt-6.2-sol; the model is not supported on your current tier."
          )
        )
      ).toMatchObject({ class: 'quota', bucket: 'codex' })

      expect(
        parseHarnessEnd(
          input(
            'claude',
            'claude-sonnet-5-5',
            "Invalid API key · Please run /login. There's an issue with the selected model (claude-sonnet-5-5)."
          )
        )
      ).toMatchObject({ class: 'auth' })
    })

    it('lets a structured model error code win on a failed exit even if text mentions a limit', () => {
      const tail =
        'ERROR: {"type":"error","status":404,"error":{"message":"You\'ve hit your usage limit for unknown model gpt-99","code":"model_not_found"}}'
      expect(parseHarnessEnd(input('codex', 'gpt-99', tail))).toMatchObject({
        class: 'model',
      })
    })

    it('never classifies a model error on exit 0, live startup watch, or non-terminal tool output', () => {
      const structured =
        '{"type":"error","status":400,"error":{"message":"The model is not supported.","code":"model_not_found"}}'
      const plain = 'Error: unknown model "gemini-99"'

      expect(
        parseHarnessEnd(input('codex', 'gpt-99', structured, { exitCode: 0 }))
          .class
      ).toBe('none')
      expect(
        parseHarnessEnd(input('agy', 'gemini-99', plain, { exitCode: 0 })).class
      ).toBe('none')
      expect(
        parseHarnessEnd(
          input('agy', 'gemini-99', plain, { exitCode: null, alive: true })
        ).class
      ).toBe('none')
      expect(
        parseHarnessEnd(
          input(
            'claude',
            'claude-sonnet-5-5',
            '{"type":"tool_result","message":"Error: unknown model foo"}'
          )
        ).class
      ).toBe('none')
    })
  })
})
