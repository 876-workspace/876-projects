import { DEFAULT_BRANDING } from '@876/core/branding'
import { resolveDocumentTemplate } from '@876/core/document-templates'
import { describe, expect, it } from 'vitest'

import { sampleDocumentFor } from './sample-document'
import { renderDocumentHtml } from './html'
import { TEMPLATED_DOCUMENT_CSS } from './styles'

function props() {
  return {
    title: 'Invoice',
    documentType: 'invoice' as const,
    layout: 'standard' as const,
    settings: resolveDocumentTemplate('standard', 'invoice', {}),
    branding: DEFAULT_BRANDING,
    document: sampleDocumentFor('invoice'),
  }
}

describe('renderDocumentHtml', () => {
  it('starts with a doctype', () => {
    expect(renderDocumentHtml(props()).startsWith('<!doctype html>')).toBe(true)
  })

  it('declares UTF-8 in the head', () => {
    expect(renderDocumentHtml(props())).toContain('<meta charset="utf-8">')
  })

  it('escapes markup in the title', () => {
    const html = renderDocumentHtml({
      ...props(),
      title: '<script>alert(1)</script>',
    })
    expect(html).toContain(
      '<title>&lt;script&gt;alert(1)&lt;/script&gt;</title>'
    )
    expect(html).not.toContain('<title><script>')
  })

  it('escapes the language attribute', () => {
    expect(renderDocumentHtml({ ...props(), lang: 'en" onload="x' })).toContain(
      'lang="en&quot; onload=&quot;x"'
    )
  })

  it('uses a4 portrait page size', () => {
    expect(renderDocumentHtml(props())).toContain('@page { size: a4 portrait;')
  })

  it('uses letter landscape page size', () => {
    const input = props()
    input.settings.general.paperSize = 'letter'
    input.settings.general.orientation = 'landscape'
    expect(renderDocumentHtml(input)).toContain(
      '@page { size: letter landscape;'
    )
  })

  it('uses 80mm auto page size for a receipt', () => {
    const input = props()
    input.settings.general.paperSize = 'receipt-80mm'
    expect(renderDocumentHtml(input)).toContain('@page { size: 80mm auto;')
  })

  it('writes all four margins in inches', () => {
    const input = props()
    input.settings.general.margins = {
      top: 0.1,
      right: 0.2,
      bottom: 0.3,
      left: 0.4,
    }
    expect(renderDocumentHtml(input)).toContain(
      'margin: 0.1in 0.2in 0.3in 0.4in;'
    )
  })

  it('embeds the complete stylesheet exactly once', () => {
    const html = renderDocumentHtml(props())
    expect(html.split(TEMPLATED_DOCUMENT_CSS)).toHaveLength(2)
    expect(html.match(/<style>/g)).toHaveLength(1)
  })

  it('escapes customer markup', () => {
    const input = props()
    input.document.recipient.name = '<img onerror="alert(1)">'
    const html = renderDocumentHtml(input)
    expect(html).toContain('&lt;img onerror=&quot;alert(1)&quot;&gt;')
    expect(html).not.toContain('<img onerror=')
  })

  it('escapes placeholder markup', () => {
    const input = props()
    input.settings.header.show = true
    input.settings.header.content = '%organization.name%'
    input.document.seller.name = '<img onerror="bad()">'
    const html = renderDocumentHtml(input)
    expect(html).toContain('&lt;img onerror=&quot;bad()&quot;&gt;')
    expect(html).not.toContain('<img onerror=')
  })

  it('contains no Tailwind utility class in class attributes', () => {
    const classes = [
      ...renderDocumentHtml(props()).matchAll(/class="([^"]*)"/g),
    ].flatMap((match) => match[1]!.split(/\s+/))
    expect(classes).not.toEqual(
      expect.arrayContaining([
        expect.stringMatching(
          /^(?:px|py|mt|mb|text|font|grid|flex)-[\w[\]./-]+$/
        ),
      ])
    )
  })

  it('defines every class used by a sample invoice', () => {
    const classes = new Set(
      [...renderDocumentHtml(props()).matchAll(/class="([^"]*)"/g)].flatMap(
        (match) => match[1]!.split(/\s+/)
      )
    )
    for (const name of classes) {
      expect(TEMPLATED_DOCUMENT_CSS, name).toMatch(
        new RegExp(`\\.${name}(?=[\\s.{:])`)
      )
    }
  })

  it('returns identical output for identical input', () => {
    const input = props()
    expect(renderDocumentHtml(input)).toBe(renderDocumentHtml(input))
  })

  it('keeps paper in the light color scheme', () => {
    expect(TEMPLATED_DOCUMENT_CSS).toContain('color-scheme:light')
    expect(TEMPLATED_DOCUMENT_CSS).toContain('print-color-adjust:exact')
  })

  it('renders the general font size in points on the document root', () => {
    const input = props()
    input.settings.general.fontSize = 12
    expect(renderDocumentHtml(input)).toMatch(
      /<article[^>]*style="[^"]*font-size:12pt/
    )
  })

  it('renders the table header size in points', () => {
    const input = props()
    input.settings.table.header.fontSize = 13
    expect(renderDocumentHtml(input)).toMatch(
      /<thead><tr style="font-size:13pt/
    )
  })

  it('renders the table row size in points', () => {
    const input = props()
    input.settings.table.row.fontSize = 14
    expect(renderDocumentHtml(input)).toMatch(
      /<tbody style="font-size:14pt/
    )
  })

  it('renders item descriptions in points', () => {
    const input = props()
    input.settings.table.description.fontSize = 7
    expect(renderDocumentHtml(input)).toMatch(
      /<span style="font-size:7pt[^"]*" class="d876-doc__text-line"/
    )
  })

  it('renders other template font settings in points', () => {
    const input = props()
    input.settings.header.show = true
    input.settings.header.content = 'Header'
    input.settings.header.fontSize = 7
    input.settings.organization.name.fontSize = 11
    input.settings.documentDetails.titleStyle.fontSize = 27
    input.settings.totals.balanceDueStyle.fontSize = 15
    input.settings.otherDetails.notes.fontSize = 10
    input.settings.footer.fontSize = 6
    const html = renderDocumentHtml(input)
    for (const size of [7, 11, 27, 15, 10, 6]) {
      expect(html).toContain(`font-size:${size}pt`)
    }
  })

  it('has no rem-based font sizes or line heights in the scoped CSS', () => {
    expect(TEMPLATED_DOCUMENT_CSS).not.toMatch(
      /(?:font-size|line-height):[^;}]*(?:rem|px)/
    )
  })

  it('uses base-relative sizes for body, labels, and display text', () => {
    expect(TEMPLATED_DOCUMENT_CSS).toMatch(
      /\.d876-doc__contact \{[^}]*font-size:1em/
    )
    expect(TEMPLATED_DOCUMENT_CSS).toMatch(
      /\.d876-doc__section-label \{[^}]*font-size:0\.85em/
    )
    expect(TEMPLATED_DOCUMENT_CSS).toMatch(
      /\.d876-doc__balance-amount \{[^}]*font-size:2\.2em/
    )
  })

  it('changes only the root style when the general font size changes', () => {
    const input = props()
    input.settings.general.fontSize = 11
    const before = renderDocumentHtml(input)
    input.settings.general.fontSize = 12
    const after = renderDocumentHtml(input)
    expect(after).toBe(before.replace('font-size:11pt', 'font-size:12pt'))
  })
})
