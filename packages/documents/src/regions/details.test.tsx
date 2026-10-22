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

describe('project detail field', () => {
  it('renders nothing for the project row without a supplied project', () => {
    // ARRANGE
    renderDocument((draft) => {
      const entry = draft.documentDetails.fields.find(
        (field) => field.key === 'project'
      )
      if (entry) entry.show = true
    })

    // ASSERT
    expect(screen.queryByText('Project')).not.toBeInTheDocument()
  })

  it('renders the project row once a project name is supplied', () => {
    // ARRANGE
    const doc = sampleDoc()
    doc.details.project = 'Harbour View Villas — Phase 2'
    renderDocument((draft) => {
      const entry = draft.documentDetails.fields.find(
        (field) => field.key === 'project'
      )
      if (entry) entry.show = true
    }, doc)

    // ASSERT
    expect(screen.getByText('Project')).toBeInTheDocument()
    expect(
      screen.getByText('Harbour View Villas — Phase 2')
    ).toBeInTheDocument()
  })
})

describe('detail custom fields', () => {
  it('renders document custom fields after the built-in detail rows', () => {
    const doc = sampleDoc()
    doc.detailsCustomFields = [
      { key: 'po', label: 'Purchase order', value: 'PO-42' },
      { key: 'site', label: 'Site', value: 'Montego Bay' },
    ]
    renderDocument(undefined, doc)

    expect(screen.getByText('Purchase order')).toBeInTheDocument()
    expect(screen.getByText('PO-42')).toBeInTheDocument()
    expect(screen.getByText('Site')).toBeInTheDocument()
  })

  it('hides document custom fields when the toggle is off', () => {
    const doc = sampleDoc()
    doc.detailsCustomFields = [
      { key: 'po', label: 'Purchase order', value: 'PO-42' },
    ]
    renderDocument((draft) => {
      draft.documentDetails.showCustomFields = false
    }, doc)

    expect(screen.queryByText('Purchase order')).not.toBeInTheDocument()
    expect(screen.queryByText('PO-42')).not.toBeInTheDocument()
  })
})
