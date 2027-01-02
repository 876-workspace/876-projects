import { describe, expect, it } from 'vitest'
import { sanitizeActivityText } from '@876/projects/agent-activity'

import { classifyExit } from './classify.js'
import { buildRecoveryReport, earlyHarnessError, finalHarnessFailure, lastToolMessage, type RecoveryInput } from './recovery-report.js'

const exit = {
  at: 1,
  code: 1,
  known: true,
  signal: null,
  cause: 'exit' as const,
  detail: null,
}
const input = (change: Partial<RecoveryInput> = {}): RecoveryInput => ({
  executionId: 'agex_1',
  classification: classifyExit({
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
  }),
  exit: { ...exit, code: 0 },
  harness: 'codex',
  durationMs: 65_000,
  lastActivity: null,
  changes: { paths: ['src/a.ts'], diffStat: ' src/a.ts | 2 +-' },
  scope: { inScope: ['src/a.ts'], outsideScope: [], forbidden: [] },
  sharedTree: false,
  outputTail: 'line',
  ...change,
})

describe('buildRecoveryReport', () => {
  it('writes a partial recovery report with changes', () => {
    const report = buildRecoveryReport(input())
    expect(report).toMatchObject({
      kind: 'recovery',
      status: 'partial',
      title: 'Recovery report (synthetic): exited',
      sourceRef: 'daemon:recovery:agex_1',
      summary:
        'The worker exited with code 0 without a report. Review the working tree. 1 changed paths; 0 outside scope; no checks observed.',
    })
    expect(report.bodyMarkdown).toContain('- Duration: 1m 5s')
    expect(report.bodyMarkdown).toContain('- Last activity: none recorded')
    expect(report.bodyMarkdown).toContain(
      'Review the diff above, then accept it after your own verification'
    )
    expect(report.bodyMarkdown).not.toMatch(/passed/i)
  })

  it('leaves a clean exit open for review even when nothing changed', () => {
    const report = buildRecoveryReport(
      input({
        changes: { paths: [], diffStat: '' },
        scope: { inScope: [], outsideScope: [], forbidden: [] },
      })
    )
    expect(report).toMatchObject({ status: 'partial', result: 'partial' })
    expect(report.bodyMarkdown).toContain(
      'No changes in the working tree since the worker started.'
    )
    expect(report.bodyMarkdown).toContain('Review the working tree')
  })

  it('says a worker that did no work failed, and shows its output (PROJ-226)', () => {
    const report = buildRecoveryReport(
      input({
        classification: classifyExit({
          exitCode: 0,
          signal: null,
          exitKnown: true,
          connected: false,
          worked: true,
          noWork: true,
          managed: true,
          outputTail: '',
          reportResult: null,
          maxRuntimeMs: null,
          cause: 'exit',
          detail: null,
        }),
        harness: 'agy',
        changes: { paths: [], diffStat: '' },
        scope: { inScope: [], outsideScope: [], forbidden: [] },
        outputTail: 'agy: no MCP server configured',
      })
    )
    expect(report).toMatchObject({
      status: 'final',
      result: 'failed',
      title:
        'Recovery report (synthetic): did no work: exited without a session, activity, changes or a report',
    })
    expect(report.bodyMarkdown).toContain('agy: no MCP server configured')
    expect(report.bodyMarkdown).toContain(
      'Read the output above to see why agy did nothing'
    )
  })

  it('redacts secrets in the output tail and keeps 20 lines', () => {
    const tail = [
      ...Array.from({ length: 30 }, (_, index) => `line ${index}`),
      'Authorization: Bearer abcdefghijklmnop',
    ].join('\n')
    const body = buildRecoveryReport(input({ outputTail: tail })).bodyMarkdown
    expect(body).toContain('Bearer [redacted]')
    expect(body).not.toContain('abcdefghijklmnop')
    expect(body).not.toContain('line 5\n')
    expect(body).toContain('line 29')
  })

  it('names an unobserved exit and the missing output', () => {
    const body = buildRecoveryReport(
      input({
        exit: { ...exit, known: false, code: null },
        outputTail: null,
        sharedTree: true,
      })
    ).bodyMarkdown
    expect(body).toContain('- Exit: unknown (876 did not start this process)')
    expect(body).toContain(
      'No output was captured (876 did not start this process).'
    )
    expect(body).toContain('Other workers were active in the same working tree')
  })

  it('names a lost worker by its detail and an exit 876 started but did not see', () => {
    const lostExit = {
      ...exit,
      known: false,
      code: null,
      cause: 'lost' as const,
      detail:
        'worker process disappeared before the daemon saw its exit status',
    }
    const report = buildRecoveryReport(
      input({
        exit: lostExit,
        classification: classifyExit({
          exitCode: null,
          signal: null,
          exitKnown: false,
          connected: true,
          managed: true,
          outputTail: '',
          reportResult: null,
          maxRuntimeMs: null,
          cause: 'lost',
          detail: lostExit.detail,
        }),
        changes: { paths: [], diffStat: '' },
        scope: { inScope: [], outsideScope: [], forbidden: [] },
      })
    )
    expect(report).toMatchObject({
      status: 'final',
      result: 'failed',
      title:
        'Recovery report (synthetic): worker process disappeared before the daemon saw its exit status',
    })
    expect(report.bodyMarkdown).toContain(
      '- Exit: unknown (876 did not observe an exit status)'
    )
  })

  it('is partial with its own source per attempt when the worker hit a usage limit, even with no changes', () => {
    const report = buildRecoveryReport(
      input({
        exit: { ...exit, code: 1 },
        classification: classifyExit({
          exitCode: 1,
          signal: null,
          exitKnown: true,
          connected: true,
          managed: true,
          outputTail: "You've hit your usage limit.",
          reportResult: null,
          maxRuntimeMs: null,
          cause: 'exit',
          detail: null,
          now: 1,
          launch: { harness: 'codex', model: 'gpt-6.2-sol' },
        }),
        changes: { paths: [], diffStat: '' },
        scope: { inScope: [], outsideScope: [], forbidden: [] },
        quotaAttempt: 2,
      })
    )
    expect(report).toMatchObject({
      status: 'partial',
      sourceRef: 'daemon:recovery:agex_1:quota:2',
      title: 'Recovery report (synthetic): quota reached',
    })
    expect(report).not.toHaveProperty('result')
  })

  it('lists forbidden and out-of-scope paths', () => {
    const report = buildRecoveryReport(
      input({
        scope: {
          inScope: [],
          outsideScope: ['x.ts'],
          forbidden: ['x.ts'],
        },
      })
    )
    expect(report.bodyMarkdown).toContain('- Outside scopePaths: x.ts')
    expect(report.bodyMarkdown).toContain('- Forbidden paths changed: x.ts')
    expect(report.summary).toContain('1 outside scope')
  })

  it('carries what the worker wrote to its report file, redacted', () => {
    const report = buildRecoveryReport(
      input({
        writtenReport: 'Done: edited a.ts. auth Bearer abcdefghijklmnop1234',
      })
    )
    expect(report.bodyMarkdown).toContain('## Report the worker wrote')
    expect(report.bodyMarkdown).toContain('Done: edited a.ts.')
    expect(report.bodyMarkdown).not.toContain('abcdefghijklmnop1234')
    expect(buildRecoveryReport(input()).bodyMarkdown).not.toContain(
      'Report the worker wrote'
    )
  })

  const failing = (outputTail: string, code = 1) => {
    const base = input()
    return input({
      outputTail,
      exit: { ...exit, code },
      classification: {
        ...base.classification,
        endReason: 'crashed',
        runtimeStatus: 'startup_failed',
        endDetail: null,
      },
    })
  }

  it.each([
    ['Error: your payment is past due', 'Account subscription refused (billing)'],
    [
      '--dangerously-skip-permissions cannot be used with root/sudo privileges',
      'Root launch refused',
    ],
  ])('names the cause from "%s"', (tail, cause) => {
    const report = buildRecoveryReport(failing(`warming up\n${tail}\n`))
    expect(report.bodyMarkdown).toContain(`- Cause: ${cause}`)
    expect(report.title).toBe(`Recovery report (synthetic): ${cause}`)
  })

  it('uses the last error line for an unknown error and redacts secrets', () => {
    const report = buildRecoveryReport(
      failing('a\nBearer abcdefghijklmnop1234 failed\nsegfault in foo')
    )
    expect(report.bodyMarkdown).toContain('- Cause: exited with code 1: segfault in foo')
    expect(report.bodyMarkdown).toContain('## Last error lines')
    expect(report.bodyMarkdown).not.toContain('abcdefghijklmnop1234')
  })
})

describe('terminal harness diagnostics stay evidence, not instructions', () => {
  it('extracts bounded, redacted errors without including ordinary stream events', () => {
    const secret = 'sk-ant-fakePreviewSecret0123456789'
    const log = [
      JSON.stringify({ type: 'item.completed', item: { text: 'private worker output' } }),
      JSON.stringify({ type: 'turn.failed', error: { message: `gateway failed ${secret} ${'x'.repeat(800)}` } }),
      JSON.stringify({ type: 'turn.completed' }),
    ].join('\n')
    const diagnostic = earlyHarnessError(log)!
    expect(diagnostic).toContain('[redacted]')
    expect(diagnostic).not.toContain(secret)
    expect(diagnostic).not.toContain('private worker output')
    expect(diagnostic.length).toBeLessThanOrEqual(500)
    expect(earlyHarnessError('ordinary output\nError: connection failed\n')).toBe('Error: connection failed')
    expect(earlyHarnessError('ordinary output')).toBeNull()
  })

  it.each([
    ['{"detail":"Model unavailable."}', 'Model unavailable.'],
    ['{"type":"error","error":{"message":"Model unavailable."}}', 'Model unavailable.'],
    ['{"error":{"message":"{\\"message\\":\\"Model unavailable.\\"}"}}', 'Model unavailable.'],
    ['{"detail":[{"loc":"model"}]}', '{"detail":[{"loc":"model"}]}'],
  ])('unwraps the error body %s', (message, sentence) => {
    expect(finalHarnessFailure(JSON.stringify({ type: 'turn.failed', error: { message } }))).toBe(sentence)
  })

  it('reports a final structured failure even when trailing events have no error message', () => {
    const log = [
      JSON.stringify({ type: 'result', is_error: true, errors: ['Model unavailable. sk-ant-fakePreviewSecret0123456789'] }),
      JSON.stringify({ type: 'session.end', note: 'Trailing metadata, not the error' }),
    ].join('\n')
    const base = input()
    const result = buildRecoveryReport(input({
      outputTail: log, startupFailure: true,
      launchCommand: ['/private/path/claude', '--model=custom-value', 'Private worker prompt'],
      classification: { ...base.classification, runtimeStatus: 'startup_failed', endReason: 'crashed' },
    }))
    expect(result.bodyMarkdown).toContain('## Final harness error (redacted)')
    expect(result.bodyMarkdown).toContain('Model unavailable. [redacted]')
    expect(result.bodyMarkdown).not.toContain('sk-ant-fakePreviewSecret0123456789')
    expect(result.bodyMarkdown).not.toContain('Private worker prompt')
    expect(result.bodyMarkdown).not.toContain('/private/path')
    expect(result.bodyMarkdown).not.toContain('custom-value')
  })

  it('reads an Antigravity error result envelope', () => {
    const line = JSON.stringify({
      event: 'result',
      result: { status: 'ERROR', error: 'Individual quota reached for this model.' },
    })
    expect(finalHarnessFailure(line)).toBe('Individual quota reached for this model.')
  })

  it('does not treat a successful Antigravity result envelope as a failure', () => {
    const line = JSON.stringify({
      event: 'result',
      result: { status: 'SUCCESS', error: 'ignored warning' },
    })
    expect(finalHarnessFailure(line)).toBeNull()
  })
})

// Regression: PROJ-1613, the cause at the end of a long line was cut off.
it.each([
  [`${'loading '.repeat(200)}Model unavailable.`, /^loading .* Model unavailable\.$/],
  ['{"type":"item"}\n{ rest of a long line: Model unavailable.', /^\{ rest .* unavailable\.$/],
  ['Model unavailable.\n{"type":"item","text":"cut of', /^Model unavailable\.$/],
])('ends with the last words of a tool', (output, expected) => {
  const message = lastToolMessage(output)!
  expect(message).toMatch(expected)
  expect(sanitizeActivityText(message)).toBe(message)
})
