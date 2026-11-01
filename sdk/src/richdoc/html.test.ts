import { describe, expect, it } from 'vitest'

import {
  createRichDocFullDoc,
  createRichDocSpikeDoc,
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

  it('renders writing blocks semantically', () => {
    expect(
      richDocToStaticHtml(
        docOf('paragraph', {
          content: [
            { type: 'text', text: 'Hi ' },
            { type: 'text', text: 'there', marks: [{ type: 'bold' }] },
            { type: 'mention', userId: 'user_1', label: 'Ada' },
          ],
        })
      )
    ).toBe(
      '<article class="rd-doc"><p class="rd-block rd-paragraph" data-block="paragraph" id="rd-blk_1">Hi <strong>there</strong><span class="rd-mention" data-user-id="user_1">@Ada</span></p></article>'
    )
    expect(
      richDocToStaticHtml(
        docOf('heading', { level: 2, content: [{ type: 'text', text: 'T' }] })
      )
    ).toContain('<h2 class="rd-block rd-heading"')
    expect(
      richDocToStaticHtml(
        docOf(
          'heading',
          { level: 1, content: [{ type: 'text', text: 'T' }] },
          {}
        ),
        { headingOffset: 1 }
      )
    ).toContain('<h2 class="rd-block rd-heading"')
  })

  it('renders lists, tasks, quotes, dividers and callouts', () => {
    const html = richDocToStaticHtml(
      parseRichDoc({
        schema: '876.richdoc',
        version: 1,
        blocks: [
          {
            id: 'blk_1',
            type: 'numbered-list',
            data: {
              items: [
                {
                  id: 'blk_2',
                  content: [{ type: 'text', text: 'a' }],
                  children: [],
                },
              ],
              start: 3,
            },
          },
          {
            id: 'blk_3',
            type: 'checklist',
            data: {
              items: [
                {
                  id: 'blk_4',
                  content: [{ type: 'text', text: 't' }],
                  checked: true,
                  children: [],
                },
              ],
            },
          },
          {
            id: 'blk_5',
            type: 'quote',
            data: {
              content: [{ type: 'text', text: 'q' }],
              attribution: 'Ada',
            },
          },
          { id: 'blk_6', type: 'divider', data: {} },
          {
            id: 'blk_7',
            type: 'callout',
            data: {
              tone: 'danger',
              content: [{ type: 'text', text: 'c' }],
            },
          },
        ],
      })
    )
    expect(html).toContain('<ol class="rd-block rd-numbered-list rd-list"')
    expect(html).toContain('start="3"')
    expect(html).toContain(
      '<label class="rd-task"><input type="checkbox" disabled checked>'
    )
    expect(html).toContain('<footer>— Ada</footer>')
    expect(html).toContain('<hr class="rd-block rd-divider"')
    expect(html).toContain('rd-callout rd-tone-danger')
  })

  it('renders code, tables, images and bookmarks', () => {
    const html = richDocToStaticHtml(
      parseRichDoc({
        schema: '876.richdoc',
        version: 1,
        blocks: [
          {
            id: 'blk_1',
            type: 'code',
            data: { language: 'ts', source: 'a < b', filename: 'a.ts' },
          },
          {
            id: 'blk_2',
            type: 'table',
            data: {
              columns: [
                { header: [{ type: 'text', text: 'H' }], align: 'center' },
              ],
              rows: [{ cells: [[{ type: 'text', text: 'c' }]] }],
              caption: [{ type: 'text', text: 'Cap' }],
            },
          },
          {
            id: 'blk_3',
            type: 'image',
            data: {
              url: 'https://example.com/a.png',
              alt: 'Alt',
              width: 8,
              caption: [{ type: 'text', text: 'Fig' }],
            },
          },
          {
            id: 'blk_4',
            type: 'bookmark',
            data: {
              url: 'https://example.com',
              title: 'Site',
              description: 'Desc',
              siteName: 'Ex',
            },
          },
        ],
      })
    )
    expect(html).toContain('<code class="rd-code rd-lang-ts">a &lt; b</code>')
    expect(html).toContain('<div class="rd-filename">a.ts</div>')
    expect(html).toContain('<caption>Cap</caption>')
    expect(html).toContain('<th scope="col" class="rd-align-center">H</th>')
    expect(html).toContain(
      '<img class="rd-image" src="https://example.com/a.png" alt="Alt" loading="lazy" width="8">'
    )
    expect(html).toContain('<figcaption>Fig</figcaption>')
    expect(html).toContain(
      '<a class="rd-link" href="https://example.com" rel="noopener">Site</a>'
    )
    expect(html).toContain('<p class="rd-site">Ex</p>')
  })

  it('renders references, decisions, checks and sources', () => {
    const html = richDocToStaticHtml(
      parseRichDoc({
        schema: '876.richdoc',
        version: 1,
        blocks: [
          {
            id: 'blk_1',
            type: 'reference',
            data: {
              targetType: 'issue',
              targetId: 'iss_1',
              fallback: { title: 'Bug', summary: 'Fix.' },
            },
          },
          {
            id: 'blk_2',
            type: 'decision',
            data: {
              title: [{ type: 'text', text: 'T' }],
              status: 'accepted',
              content: [{ type: 'text', text: 'Why.' }],
              decidedBy: 'user_1',
              decidedAt: 1700000000,
            },
          },
          {
            id: 'blk_3',
            type: 'acceptance-criteria',
            data: {
              items: [
                {
                  id: 'blk_4',
                  content: [{ type: 'text', text: 'Fast' }],
                  status: 'passed',
                },
              ],
            },
          },
          {
            id: 'blk_5',
            type: 'dependency',
            data: {
              targetType: 'run',
              targetId: 'run_1',
              kind: 'blocks',
              fallbackTitle: 'Run',
            },
          },
        ],
      })
    )
    expect(html).toContain('data-target-type="issue" data-target-id="iss_1"')
    expect(html).toContain('data-status="accepted"')
    expect(html).toContain('datetime="2023-11-14T22:13:20.000Z"')
    expect(html).toContain('data-kind="blocks"')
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

  it('honors alignment and collapsed attrs without gating content', () => {
    const html = richDocToStaticHtml(
      docOf(
        'paragraph',
        { content: [{ type: 'text', text: 'Hi' }] },
        { attrs: { alignment: 'center', collapsed: true } }
      )
    )
    expect(html).toContain('rd-align-center')
    expect(html).toContain('rd-collapsed')
    expect(html).toContain('data-collapsed="true"')
    expect(html).toContain('>Hi</p>')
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

  it('adds heading anchors only when asked', () => {
    const doc = parseRichDoc(
      createRichDocSpikeDoc(createSequentialId('blk_spike'))
    )
    expect(richDocToStaticHtml(doc)).not.toContain('rd-anchor')
    const html = richDocToStaticHtml(doc, { headingAnchors: true })
    expect(html).toContain('<a class="rd-anchor" href="#rd-blk_spike_1"')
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

  it('renders deterministically', () => {
    const doc = parseRichDoc(
      createRichDocSpikeDoc(createSequentialId('blk_spike'))
    )
    expect(richDocToStaticHtml(doc)).toBe(richDocToStaticHtml(doc))
    expect(richDocToStaticHtml(doc)).toContain('<article class="rd-doc">')
  })
})
