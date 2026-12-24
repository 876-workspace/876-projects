import { describe, expect, it } from 'vitest'

import { isAllowedRichDocUrl } from './index.js'

describe('richdoc url policy', () => {

  it.each([
    'javascript:alert(1)',
    'JAVASCRIPT:alert(1)',
    'java\tscript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'file:///etc/passwd',
    '/relative/path',
    '#fragment',
    '//example.com/protocol-relative',
    'https://example.com/has space',
    'https://example.com/has\ttab',
    'https://example.com/quote"',
    'https://example.com/less<than',
    'https://example.com/back\\slash',
    'https://example.com/\u0000null',
    '',
    '   ',
    'x'.repeat(2049),
  ])('rejects %s as a link', (url) => {
    expect(isAllowedRichDocUrl(url, 'link')).toBe(false)
  })

  it('allows only absolute https for media', () => {
    expect(isAllowedRichDocUrl('https://example.com/a.png', 'media')).toBe(true)
    for (const url of [
      'http://example.com/a.png',
      'mailto:ada@example.com',
      'tel:+18765550100',
      'data:image/png;base64,AAAA',
      '/uploads/a.png',
    ]) {
      expect(isAllowedRichDocUrl(url, 'media')).toBe(false)
    }
  })
})
