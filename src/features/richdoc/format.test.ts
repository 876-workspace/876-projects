import { describe, expect, it } from 'vitest'

import {
  markdownToRichDocDraft,
  parseStoredRichDoc,
  summarizeLosses,
} from './format.js'

describe('richdoc format helpers', () => {
  it('parses stored rich content and rejects foreign shapes', () => {
    expect(parseStoredRichDoc(null)).toBeNull()
    expect(parseStoredRichDoc(undefined)).toBeNull()
    expect(parseStoredRichDoc({ nope: true })).toBeNull()
    const draft = markdownToRichDocDraft('Hello')
    const parsed = parseStoredRichDoc(JSON.parse(JSON.stringify(draft.doc)))
    expect(parsed?.blocks.length).toBe(1)
  })

  it('summarizes interchange losses for disclosure', () => {
    expect(summarizeLosses([])).toBeNull()
    const summary = summarizeLosses([
      { code: 'markdown/degraded', message: 'a' },
      { code: 'markdown/degraded', message: 'b' },
    ])
    expect(summary).toContain('2 approximations')
    expect(summary).toContain('markdown/degraded (×2)')
  })
})
