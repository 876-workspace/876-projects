import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DEFAULT_BRANDING } from '@876/core/branding'
import {
  DOCUMENT_TEMPLATE_LAYOUTS,
  layoutDefaults,
} from '@876/core/document-templates'

import { sampleDocumentFor, sampleLongDocumentFor } from './sample-document'
import { TemplatedDocument } from './templated-document'

const GOLDEN_DIR = join(dirname(fileURLToPath(import.meta.url)), '__golden__')

/**
 * Golden parity for the L1 layout-descriptor refactor. Every layout × every
 * document type it supports must render byte-identical HTML before and after
 * the region split. Never regenerate these fixtures to make a refactor pass —
 * a mismatch means the refactor changed output. To regenerate after an
 * intentional rendering change, delete the fixture and re-run twice.
 */
describe('layout golden parity', () => {
  for (const layout of DOCUMENT_TEMPLATE_LAYOUTS) {
    for (const documentType of layout.documentTypes) {
      it(`renders ${layout.key} x ${documentType} byte-identically`, () => {
        // ARRANGE
        const settings = layoutDefaults(layout.key, documentType)
        const document = sampleDocumentFor(documentType)
        const path = join(GOLDEN_DIR, `${layout.key}-${documentType}.html`)

        // ACT
        const html = renderToStaticMarkup(
          <TemplatedDocument
            documentType={documentType}
            layout={layout.key}
            settings={settings}
            branding={DEFAULT_BRANDING}
            document={document}
          />
        )

        // ASSERT
        let expected: string | null = null
        try {
          expected = readFileSync(path, 'utf8')
        } catch {
          expected = null
        }
        if (expected === null) {
          mkdirSync(GOLDEN_DIR, { recursive: true })
          writeFileSync(path, html)
          throw new Error(
            `Golden fixture created for ${layout.key} x ${documentType}; re-run to verify.`
          )
        }
        expect(html).toBe(expected)
      })
    }
  }
})

/**
 * Multi-page goldens for long invoices. The long sample carries enough lines
 * to break across A4 pages; fixtures are HTML generated the same way as the
 * short goldens above.
 */
describe('layout golden parity (long invoice)', () => {
  for (const layout of DOCUMENT_TEMPLATE_LAYOUTS) {
    if (!layout.documentTypes.includes('invoice')) continue
    it(`renders ${layout.key} x invoice-long byte-identically`, () => {
      // ARRANGE
      const settings = layoutDefaults(layout.key, 'invoice')
      const document = sampleLongDocumentFor('invoice')
      const path = join(GOLDEN_DIR, `${layout.key}-invoice-long.html`)

      // ACT
      const html = renderToStaticMarkup(
        <TemplatedDocument
          documentType="invoice"
          layout={layout.key}
          settings={settings}
          branding={DEFAULT_BRANDING}
          document={document}
        />
      )

      // ASSERT
      let expected: string | null = null
      try {
        expected = readFileSync(path, 'utf8')
      } catch {
        expected = null
      }
      if (expected === null) {
        mkdirSync(GOLDEN_DIR, { recursive: true })
        writeFileSync(path, html)
        throw new Error(
          `Golden fixture created for ${layout.key} x invoice-long; re-run to verify.`
        )
      }
      expect(html).toBe(expected)
    })
  }
})

describe('long invoice page-break structure', () => {
  it('repeats long invoice headers through thead', () => {
    // ARRANGE
    const invoiceLayouts = DOCUMENT_TEMPLATE_LAYOUTS.filter((layout) =>
      layout.documentTypes.includes('invoice')
    )

    // ACT + ASSERT — one thead per table so Chromium repeats it on each page.
    for (const layout of invoiceLayouts) {
      const settings = layoutDefaults(layout.key, 'invoice')
      const document = sampleLongDocumentFor('invoice')
      const html = renderToStaticMarkup(
        <TemplatedDocument
          documentType="invoice"
          layout={layout.key}
          settings={settings}
          branding={DEFAULT_BRANDING}
          document={document}
        />
      )
      expect(html).toContain('<thead')
      expect(html).toContain('</thead>')
      expect(html).toContain('<th')
      expect(html.indexOf('<thead')).toBeLessThan(html.indexOf('<tbody'))
    }
  })

  it('places long invoice totals after the final line', () => {
    // ARRANGE
    const invoiceLayouts = DOCUMENT_TEMPLATE_LAYOUTS.filter((layout) =>
      layout.documentTypes.includes('invoice')
    )

    // ACT + ASSERT — totals must follow the last item row, never precede it.
    for (const layout of invoiceLayouts) {
      const settings = layoutDefaults(layout.key, 'invoice')
      const document = sampleLongDocumentFor('invoice')
      const html = renderToStaticMarkup(
        <TemplatedDocument
          documentType="invoice"
          layout={layout.key}
          settings={settings}
          branding={DEFAULT_BRANDING}
          document={document}
        />
      )
      const lastMarker = `batch ${document.lines.length}`
      expect(html).toContain(lastMarker)
      expect(html).toContain('d876-doc__totals-list')
      expect(html.indexOf(lastMarker)).toBeLessThan(
        html.indexOf('d876-doc__totals-list')
      )
      expect(html.lastIndexOf('<tr')).toBeLessThan(
        html.indexOf('d876-doc__totals-list')
      )
    }
  })
})
