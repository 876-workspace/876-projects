import { render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { describe, expect, it } from 'vitest'
import { DEFAULT_BRANDING } from '@876/core/branding'
import type { DocumentTemplateSettings } from '@876/core/document-templates'
import { resolveDocumentTemplate } from '@876/core/document-templates'

import { sampleDocumentFor } from '../sample-document'
import { TemplatedDocument } from '../templated-document'
import type { TemplatedDocumentData } from '../types'

function settings(
  overrides?: (draft: DocumentTemplateSettings) => void
): DocumentTemplateSettings {
  const resolved = resolveDocumentTemplate('standard', 'invoice', {})
  const draft = structuredClone(resolved)
  overrides?.(draft)
  return draft
}

function sampleDoc(): TemplatedDocumentData {
  return sampleDocumentFor('invoice')
}

function renderDocument(
  input?: (draft: DocumentTemplateSettings) => void,
  doc?: TemplatedDocumentData
) {
  return render(
    <TemplatedDocument
      documentType="invoice"
      layout="standard"
      settings={settings(input)}
      branding={DEFAULT_BRANDING}
      document={doc ?? sampleDoc()}
    />
  )
}

describe('taxable amount', () => {
  it('hides the taxable amount row by default', () => {
    // ARRANGE
    const doc = sampleDoc()
    doc.totals.taxableAmount = 'JMD 242,500.00'
    renderDocument(undefined, doc)

    // ASSERT
    expect(screen.queryByText('Taxable amount')).not.toBeInTheDocument()
  })

  it('shows the taxable amount with tax present', () => {
    // ARRANGE
    const doc = sampleDoc()
    doc.totals.taxableAmount = 'JMD 242,500.00'
    renderDocument((draft) => {
      draft.totals.showTaxableAmount = true
    }, doc)

    // ASSERT
    expect(screen.getByText('Taxable amount')).toBeInTheDocument()
    expect(screen.getByText('JMD 242,500.00')).toBeInTheDocument()
  })

  it('hides the taxable amount when the document has no tax', () => {
    // ARRANGE
    const doc = sampleDoc()
    doc.totals.taxableAmount = 'JMD 242,500.00'
    doc.totals.tax = null
    renderDocument((draft) => {
      draft.totals.showTaxableAmount = true
    }, doc)

    // ASSERT
    expect(screen.queryByText('Taxable amount')).not.toBeInTheDocument()
  })
})

describe('currency symbol position', () => {
  it('prints the symbol before the amount by default', () => {
    // ARRANGE
    renderDocument()

    // ASSERT
    expect(screen.getByText('JMD 240,000.00')).toBeInTheDocument()
  })

  it('strips the symbol when the position is none', () => {
    // ARRANGE
    renderDocument((draft) => {
      draft.totals.currencySymbol = 'none'
      draft.totals.showCurrencySymbol = false
    })

    // ASSERT
    expect(screen.getByText('240,000.00')).toBeInTheDocument()
    expect(screen.queryByText('JMD 240,000.00')).not.toBeInTheDocument()
  })

  it('moves the symbol behind the amount when the position is after', () => {
    // ARRANGE
    renderDocument((draft) => {
      draft.totals.currencySymbol = 'after'
      draft.totals.showCurrencySymbol = true
    })

    // ASSERT
    expect(screen.getByText('240,000.00 JMD')).toBeInTheDocument()
  })
})

describe('payment rows', () => {
  it('hides a zero refund', () => {
    // ARRANGE
    const doc = sampleDoc()
    doc.totals.refunds = 'JMD 0.00'
    renderDocument(undefined, doc)

    // ASSERT
    expect(screen.queryByText('Refunds')).not.toBeInTheDocument()
  })

  it('shows a non-zero refund with its label', () => {
    // ARRANGE
    const doc = sampleDoc()
    doc.totals.refunds = 'JMD 5,000.00'
    renderDocument(undefined, doc)

    // ASSERT
    expect(screen.getByText('Refunds')).toBeInTheDocument()
    expect(screen.getByText('−JMD 5,000.00')).toBeInTheDocument()
  })

  it('shows written-off and retention rows when non-zero', () => {
    // ARRANGE
    const doc = sampleDoc()
    doc.totals.writeOff = 'JMD 1,200.00'
    doc.totals.retention = 'JMD 2,500.00'
    renderDocument(undefined, doc)

    // ASSERT
    expect(screen.getByText('Written off')).toBeInTheDocument()
    expect(screen.getByText('Retention')).toBeInTheDocument()
  })

  it('hides written-off and retention rows when absent', () => {
    // ARRANGE
    renderDocument()

    // ASSERT
    expect(screen.queryByText('Written off')).not.toBeInTheDocument()
    expect(screen.queryByText('Retention')).not.toBeInTheDocument()
  })
})
