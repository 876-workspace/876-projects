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
  it('reads a Codex usage limit with its absolute reset in local time', () => {
    const parsed = parseHarnessEnd(
      input(
        'codex',
        'gpt-5.5',
        "ERROR: You’ve hit your usage limit. Upgrade to Plus to continue using Codex (https://chatgpt.com/explore/plus), or try again at Nov 15th 2:08 AM."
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
    expect(
      parseHarnessEnd(input('opencode', 'm', 'usage limit')).class
    ).toBe('none')
  })

  it('classifies a quota line in a live process during the startup watch', () => {
    expect(
      parseHarnessEnd(
        input('agy', 'gemini-4-argon-high', 'RESOURCE_EXHAUSTED (code 429)', {
          exitCode: null,
          alive: true,
        })
      )
    ).toMatchObject({ class: 'quota', bucket: 'argon' })
  })

  it.each(['codex', 'agy', 'claude'])('ignores a successful %s terminal event after an earlier quota event', (harness) => {
    expect(parseHarnessEnd(input(harness, 'model', '{"type":"AGY_ERROR","message":"RESOURCE_EXHAUSTED (code 429)"}\n{"type":"result","is_error":false,"result":"done"}'))).toEqual({ class: 'none', evidence: '' })
  })

  it.each(['codex', 'agy', 'claude'])('does not classify %s tool text or an old plain line', (harness) => {
    expect(parseHarnessEnd(input(harness, 'model', '{"type":"tool_result","message":"usage limit, Invalid API key"}'))).toEqual({ class: 'none', evidence: '' })
    expect(parseHarnessEnd(input(harness, 'model', 'usage limit, Invalid API key\n1\n2\n3\n4\n5'))).toEqual({ class: 'none', evidence: '' })
  })

  it('uses the same quota classification and parseable notice for every managed harness', () => {
    const tail = '{"type":"AGY_ERROR","message":"RESOURCE_EXHAUSTED (code 429): Individual quota reached. Resets in 20h48m"}'
    const classification = classifyExit({ exitCode: 3, signal: null, exitKnown: true,
      connected: true, managed: true, outputTail: tail, reportResult: null,
      maxRuntimeMs: null, cause: 'exit', detail: null, now,
      launch: { harness: 'agy', account: 'agy2', model: 'claude-sonnet-5-5-high' } })
    expect(classification).toMatchObject({ endClass: 'quota', endReason: 'usage-limit', quota: { bucket: 'claude', windowKind: 'weekly', windowInferred: true } })
    const notice = formatEndNotice({ classification, account: 'agy2', bucket: 'claude',
      run: 'run_1', machine: 'hz-agents', cwd: '/work/task', changedFiles: 3, reportWritten: false, outputTail: tail })
    expect(notice).toContain('876-ended: quota account=agy2 bucket=claude window=weekly~ resets=')
    expect(notice).toContain('evidence: RESOURCE_EXHAUSTED (code 429): Individual quota reached')
    expect(notice).toContain('work: worktree /work/task (3 files changed), report not written.')
  })
})
