import { describe, expect, it } from 'vitest'

import {
  createRichDocFullDoc,
  createSequentialId,
  parseRichDoc,
  richDocToStaticHtml,
  type RichDoc,
} from './index.js'

function docOf(
  type: string,
  data: unknown,
  extra: Record<string, unknown> = {}
): RichDoc {
  return parseRichDoc({
    schema: '876.richdoc',
    version: 1,
    blocks: [{ id: 'blk_1', type, data, ...extra }],
  })
}

function hostileDoc(blocks: unknown[]): RichDoc {
  return {
    schema: '876.richdoc',
    version: 1,
    blocks: blocks as RichDoc['blocks'],
  }
}

describe('richdoc static html', () => {
  it('renders stored line breaks without interpreting inline HTML', () => {
    expect(
      richDocToStaticHtml(
        docOf('paragraph', {
          content: [{ type: 'text', text: 'First\n<script>Second</script>' }],
        })
      )
    ).toContain('First<br>&lt;script&gt;Second&lt;/script&gt;')
  })

  it('renders visual cards and artifacts without executable output', () => {
    const html = richDocToStaticHtml(
      parseRichDoc({
        schema: '876.richdoc',
        version: 1,
        blocks: [
          {
            id: 'blk_1',
            type: 'timeline',
            data: {
              entries: [
                {
                  label: [{ type: 'text', text: 'Beta' }],
                  at: 1700000000,
                  status: 'active',
                },
              ],
            },
          },
          {
            id: 'blk_2',
            type: 'mermaid',
            data: { source: 'graph TD; A-->B' },
          },
          {
            id: 'blk_3',
            type: 'interactive-html',
            data: {
              artifactId: 'art_1',
              artifactVersion: 2,
              title: 'Demo',
              description: 'Try it.',
              previewUrl: 'https://example.com/p.png',
            },
          },
        ],
      })
    )
    expect(html).toContain('<time datetime="2023-11-14T22:13:20.000Z">')
    expect(html).toContain('rd-lang-mermaid')
    expect(html).not.toContain('<svg')
    expect(html).toContain('data-artifact="art_1" data-artifact-version="2"')
    expect(html).toContain('src="https://example.com/p.png"')
    expect(html).not.toContain('<script')
    expect(html).not.toContain('<iframe')
  })

  it('escapes hostile text, urls and markup', () => {
    const html = richDocToStaticHtml(
      hostileDoc([
        {
          id: 'blk_1',
          type: 'paragraph',
          data: {
            content: [
              { type: 'text', text: '<script>alert(1)</script>' },
              {
                type: 'text',
                text: 'x',
                marks: [{ type: 'link', href: 'javascript:alert(1)' }],
              },
              {
                type: 'text',
                text: 'y',
                marks: [{ type: 'link', href: 'java&#x09;script:alert(1)' }],
              },
            ],
          },
        },
        {
          id: 'blk_2',
          type: 'image',
          data: {
            url: 'data:image/svg+xml,<svg onload=alert(1)>',
            alt: '"><img src=x onerror=alert(1)>',
          },
        },
        {
          id: 'blk_3',
          type: 'code',
          data: { source: '</code><svg onload=alert(1)>' },
        },
      ])
    )
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(html).toContain('Image unavailable.')
    expect(html).toContain('&lt;/code&gt;&lt;svg onload=alert(1)&gt;')
    // Every emitted tag is allowlisted and attribute-free of handlers.
    const tags = [...html.matchAll(/<\/?([a-zA-Z][a-zA-Z0-9]*)(\s[^<>]*)?>/g)]
    expect(tags.length).toBeGreaterThan(0)
    const allowed = new Set([
      'article',
      'p',
      'span',
      'figure',
      'figcaption',
      'pre',
      'code',
      'em',
      'strong',
      'del',
      'a',
      'ul',
      'ol',
      'li',
      'label',
      'input',
      'blockquote',
      'footer',
      'hr',
      'aside',
      'table',
      'thead',
      'tbody',
      'tr',
      'th',
      'td',
      'caption',
      'img',
      'div',
      'section',
      'time',
    ])
    for (const tag of tags) {
      expect(allowed.has(tag[1] as string), `tag ${tag[0]}`).toBe(true)
      expect(/on[a-z]+\s*=/i.test(tag[0] as string), `handler ${tag[0]}`).toBe(
        false
      )
    }
    expect(html).not.toContain('javascript:')
    expect(html).not.toContain('<svg')
    expect(html).not.toContain('<script')
    expect(html).not.toContain('<iframe')
  })

  it('makes scrollable regions focusable only when asked', () => {
    const doc = parseRichDoc(
      createRichDocFullDoc(createSequentialId('blk_full'))
    )
    expect(richDocToStaticHtml(doc)).not.toContain('tabindex')
    const html = richDocToStaticHtml(doc, { focusableScrollers: true })
    expect(html).toContain('<pre class="rd-code" tabindex="0">')
    expect(html).toMatch(
      /class="rd-block rd-table rd-table-scroll"[^>]* tabindex="0"/
    )
  })
})
