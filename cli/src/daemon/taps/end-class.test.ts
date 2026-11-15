import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

import { endClassOf } from './end-class.js'

const readFixtureLines = (name: string): string[] =>
  readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url), 'utf8')
    .trimEnd()
    .split('\n')

const CLAUDE_LINES = readFixtureLines('claude-stream.jsonl')
const CODEX_LINES = readFixtureLines('codex-exec.jsonl')
const AGY_LINES = readFixtureLines('agy-stream.jsonl')

describe('endClassOf', () => {
  it('returns ok on clean exit code 0 and does not misclassify plain output', () => {
    const claudeSuccess = CLAUDE_LINES[15]!

    const clean = endClassOf({
      exitCode: 0,
      signal: null,
      terminal: claudeSuccess,
      tail: '',
      oomKilled: false,
    })
    const plainZero = endClassOf({
      exitCode: 0,
      signal: null,
      terminal: null,
      tail: 'Finished documenting usage limit flags.',
      oomKilled: false,
    })

    expect(clean.endClass).toBe('ok')
    expect(clean.evidence.length).toBeGreaterThan(0)
    expect(clean.evidence.length).toBeLessThanOrEqual(200)
    expect(plainZero.endClass).toBe('ok')
  })

  it('returns quota for Codex fixture turn.failed usage-limit and AGY_ERROR quota tail', () => {
    const codexQuotaLine = CODEX_LINES[22]!
    const agyQuotaLine = AGY_LINES[11]!

    const codexResult = endClassOf({
      exitCode: 1,
      signal: null,
      terminal: codexQuotaLine,
      tail: '',
      oomKilled: false,
    })
    const codexZeroExit = endClassOf({
      exitCode: 0,
      signal: null,
      terminal: codexQuotaLine,
      tail: '',
      oomKilled: false,
    })
    const agyResult = endClassOf({
      exitCode: 3,
      signal: null,
      terminal: null,
      tail: agyQuotaLine,
      oomKilled: false,
    })

    expect(codexResult).toEqual({
      endClass: 'quota',
      evidence:
        "You've hit your usage limit. Upgrade to Pro or try again at 9:41 PM.",
    })
    expect(codexZeroExit.endClass).toBe('quota')
    expect(agyResult.endClass).toBe('quota')
    expect(agyResult.evidence).toContain('RESOURCE_EXHAUSTED')
  })

  it('returns auth and redacts secrets when terminal reports an authentication failure', () => {
    const authTerminal = JSON.stringify({
      type: 'result',
      subtype: 'error_during_execution',
      is_error: true,
      result: 'Invalid API key sk_live_secret1234567890abcdef please sign in',
    })

    const result = endClassOf({
      exitCode: 1,
      signal: null,
      terminal: authTerminal,
      tail: '',
      oomKilled: false,
    })

    expect(result.endClass).toBe('auth')
    expect(result.evidence).toContain('[redacted]')
    expect(result.evidence).not.toContain('sk_live_')
  })

  it('returns oom when oomKilled is true even if killed by SIGKILL', () => {
    const result = endClassOf({
      exitCode: null,
      signal: 'SIGKILL',
      terminal: null,
      tail: 'Usage limit note ignored under kernel oom kill',
      oomKilled: true,
    })

    expect(result.endClass).toBe('oom')
    expect(result.evidence).toMatch(/out-of-memory/i)
  })

  it('returns killed when ended by a signal without oomKilled', () => {
    const result = endClassOf({
      exitCode: null,
      signal: 'SIGTERM',
      terminal: null,
      tail: '',
      oomKilled: false,
    })

    expect(result).toEqual({
      endClass: 'killed',
      evidence: 'Ended by SIGTERM.',
    })
  })

  it('returns crash for Claude fixture error result and other non-zero failures', () => {
    const claudeErrorResult = CLAUDE_LINES[18]!

    const claudeCrash = endClassOf({
      exitCode: 1,
      signal: null,
      terminal: claudeErrorResult,
      tail: '',
      oomKilled: false,
    })
    const codeCrash = endClassOf({
      exitCode: 139,
      signal: null,
      terminal: null,
      tail: '',
      oomKilled: false,
    })
    const spawnCrash = endClassOf({
      exitCode: null,
      signal: null,
      terminal: null,
      tail: '',
      oomKilled: false,
    })

    expect(claudeCrash).toEqual({
      endClass: 'crash',
      evidence: 'x',
    })
    expect(codeCrash).toEqual({
      endClass: 'crash',
      evidence: 'Exited with code 139.',
    })
    expect(spawnCrash.endClass).toBe('crash')
    expect(spawnCrash.evidence.length).toBeGreaterThan(0)
  })

  it('sanitizes evidence to a single line of at most 200 characters', () => {
    const longLine = `fatal error: ${'segment '.repeat(40)}line1\nline2\tline3`

    const result = endClassOf({
      exitCode: 1,
      signal: null,
      terminal: null,
      tail: longLine,
      oomKilled: false,
    })

    expect(result.endClass).toBe('crash')
    expect(result.evidence).not.toMatch(/[\r\n\t]/)
    expect(result.evidence.length).toBeLessThanOrEqual(200)
  })
})
