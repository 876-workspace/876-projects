import { describe, expect, it } from 'vitest'

import {
  diffMarkdownLines,
  RICHDOC_TEXTDIFF_MAX_LINE_CHARS,
  RICHDOC_TEXTDIFF_MAX_LINES,
} from './textdiff'

describe('diffMarkdownLines', () => {
  it('returns context-only ops for identical bodies', () => {
    const diff = diffMarkdownLines('# A\n\nBody\n', '# A\n\nBody\n')
    expect(diff.truncated).toBe(false)
    expect(diff.added).toBe(0)
    expect(diff.removed).toBe(0)
    expect(diff.ops.every((op) => op.op === 'context')).toBe(true)
    expect(diff.ops).toHaveLength(4)
  })

  it('marks added and removed lines around context', () => {
    const diff = diffMarkdownLines(
      '# A\n\nOld line\nTail\n',
      '# A\n\nNew line\nTail\n'
    )
    expect(diff.added).toBe(1)
    expect(diff.removed).toBe(1)
    expect(diff.ops.filter((op) => op.op !== 'context')).toEqual([
      { op: 'removed', text: 'Old line' },
      { op: 'added', text: 'New line' },
    ])
  })

  it('normalizes CRLF before comparing', () => {
    const diff = diffMarkdownLines('# A\r\nBody\r\n', '# A\nBody\n')
    expect(diff.added).toBe(0)
    expect(diff.removed).toBe(0)
  })

  it('treats a pure move as remove plus add', () => {
    const diff = diffMarkdownLines('one\ntwo\n', 'two\none\n')
    expect(diff.added).toBeGreaterThan(0)
    expect(diff.removed).toBeGreaterThan(0)
  })

  it('degrades huge bodies to a single replacement summary', () => {
    const big = `${'x\n'.repeat(RICHDOC_TEXTDIFF_MAX_LINES + 1)}`
    const diff = diffMarkdownLines(big, `${big}y\n`)
    expect(diff.truncated).toBe(true)
    expect(diff.added).toBe(1)
    expect(diff.removed).toBe(1)
    expect(diff.ops).toHaveLength(2)
  })

  it('degrades overlong lines instead of diffing them', () => {
    const long = 'x'.repeat(RICHDOC_TEXTDIFF_MAX_LINE_CHARS + 1)
    const diff = diffMarkdownLines(long, `${long}y`)
    expect(diff.truncated).toBe(true)
  })
})
