import { describe, expect, it } from 'vitest'
import {
  documentWritingWarnings,
  formatDocumentCount,
  normalizeDocumentNewlines,
} from './document-quality.js'

describe('document quality', () => {
  it('repairs transport escapes without changing fenced or inline code or serialized JSON', () => {
    expect(
      normalizeDocumentNewlines('# Objective\\n\\nRender linked narrative')
    ).toBe('# Objective\n\nRender linked narrative')
    const code = 'Text\\n`value\\n`\n```js\nconst value = "\\n"\n```\nEnd\\n'
    expect(normalizeDocumentNewlines(code)).toBe(
      'Text\n`value\\n`\n```js\nconst value = "\\n"\n```\nEnd\n'
    )
    expect(normalizeDocumentNewlines('{"body":"a\\nb"}')).toBe(
      '{"body":"a\\nb"}'
    )
    const unclosed = '```js\nconst newline = "\\n"'
    expect(normalizeDocumentNewlines(unclosed)).toBe(unclosed)
    expect(
      normalizeDocumentNewlines('Before\\n``literal `tick` and \\n``\\nAfter')
    ).toBe('Before\n``literal `tick` and \\n``\nAfter')
  })
  it('renders singular and plural revision counts', () => {
    expect(formatDocumentCount(1, 'revision')).toBe('1 revision')
    expect(formatDocumentCount(2, 'revision')).toBe('2 revisions')
  })
  it('warns without rewriting conversational boundaries and workflow titles', () => {
    expect(
      documentWritingWarnings({
        title: 'Approved final review',
        body: 'No deployment requested. The plan is now recorded.',
      })
    ).toHaveLength(3)
    expect(
      documentWritingWarnings({
        title: 'Software understanding',
        body: 'Render structured verification and dependencies.',
      })
    ).toEqual([])
  })
})
