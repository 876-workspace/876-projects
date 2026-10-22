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

describe('balance due under the title', () => {
  it('shows the balance amount under the title by default', () => {
    // ARRANGE
    const { container } = renderDocument()

    // ASSERT — the title block and the totals section each show it,
    // preserving the long-standing output for existing templates.
    expect(screen.getAllByText('Balance Due')).toHaveLength(2)
    expect(
      container.querySelectorAll('.d876-doc__balance-amount')
    ).toHaveLength(1)
  })

  it('hides the title balance amount when the toggle is off', () => {
    // ARRANGE
    const { container } = renderDocument((draft) => {
      draft.documentDetails.showBalanceDue = false
    })

    // ASSERT — the totals section keeps its own balance row.
    expect(screen.getAllByText('Balance Due')).toHaveLength(1)
    expect(
      container.querySelectorAll('.d876-doc__balance-amount')
    ).toHaveLength(0)
    expect(screen.getByText('INVOICE')).toBeInTheDocument()
  })
})

describe('organization phone line', () => {
  it('hides the labelled phone line under the title by default', () => {
    // ARRANGE
    renderDocument()

    // ASSERT — the seller block still shows the raw number; only the
    // labelled title line is new and stays off.
    expect(screen.queryByText('Phone: +1 876-555-0100')).not.toBeInTheDocument()
  })

  it('shows the labelled phone line under the title when enabled', () => {
    // ARRANGE
    renderDocument((draft) => {
      draft.documentDetails.showPhone = true
      draft.documentDetails.contactLabels.phone = 'Phone'
    })

    // ASSERT
    expect(screen.getByText('Phone: +1 876-555-0100')).toBeInTheDocument()
  })

  it('renders a renamed phone label', () => {
    // ARRANGE
    renderDocument((draft) => {
      draft.documentDetails.showPhone = true
      draft.documentDetails.contactLabels.phone = 'Tel'
    })

    // ASSERT
    expect(screen.getByText('Tel: +1 876-555-0100')).toBeInTheDocument()
  })
})

describe('copy label', () => {
  it('hides the copy label by default', () => {
    // ARRANGE
    renderDocument()

    // ASSERT
    expect(screen.queryByText('Original')).not.toBeInTheDocument()
  })

  it('shows the copy text near the title at the configured size', () => {
    // ARRANGE
    renderDocument((draft) => {
      draft.documentDetails.copyLabel.show = true
      draft.documentDetails.copyLabel.text = 'Duplicate'
      draft.documentDetails.copyLabel.fontSize = 10
    })

    // ASSERT
    const label = screen.getByText('Duplicate')
    expect(label).toBeInTheDocument()
    expect(label.style.fontSize).toBe('10pt')
  })
})
