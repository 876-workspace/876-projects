import { render, screen, within } from '@testing-library/react'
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

function showColumn(
  draft: DocumentTemplateSettings,
  key: string,
  show = true
): void {
  const entry = draft.table.columns.find((column) => column.key === key)
  if (entry) entry.show = show
}

describe('table border colour', () => {
  it('applies the custom border colour while borders are on', () => {
    // ARRANGE
    renderDocument((draft) => {
      draft.table.showBorders = true
      draft.table.borderColor = '#123456'
    })

    // ASSERT
    const header = screen.getByRole('columnheader', {
      name: 'Item & Description',
    })
    expect(header.style.borderColor).toBe('rgb(18, 52, 86)')
  })

  it('leaves borderless tables untouched by the border colour', () => {
    // ARRANGE
    renderDocument((draft) => {
      draft.table.borderColor = '#123456'
    })

    // ASSERT — the borderless table carries no inline border colour.
    const table = screen.getByRole('table')
    expect(table.getAttribute('style') ?? '').not.toContain('border-color')
  })
})

describe('tax-percent column', () => {
  it('hides the tax rate column by default', () => {
    // ARRANGE
    renderDocument()

    // ASSERT
    expect(screen.queryByText('Tax %')).not.toBeInTheDocument()
    expect(screen.queryByText('15%')).not.toBeInTheDocument()
  })

  it('shows the line tax rate when the column is enabled', () => {
    // ARRANGE
    renderDocument((draft) => {
      showColumn(draft, 'tax-percent', true)
    })

    // ASSERT
    expect(screen.getByText('Tax %')).toBeInTheDocument()
    expect(screen.getAllByText('15%')).toHaveLength(2)
  })

  it('hides the column when no line carries a rate', () => {
    // ARRANGE
    const doc = sampleDoc()
    for (const line of doc.lines) line.taxRate = null
    renderDocument((draft) => {
      showColumn(draft, 'tax-percent', true)
    }, doc)

    // ASSERT
    expect(screen.queryByText('Tax %')).not.toBeInTheDocument()
  })
})

describe('quantity shows unit', () => {
  it('keeps the unit in its own column when the toggle is off', () => {
    // ARRANGE
    renderDocument((draft) => {
      showColumn(draft, 'unit', true)
    })

    // ASSERT
    expect(screen.getByText('Unit')).toBeInTheDocument()
    expect(screen.getByText('case')).toBeInTheDocument()
  })

  it('prints the unit under the quantity and suppresses the unit column', () => {
    // ARRANGE
    renderDocument((draft) => {
      showColumn(draft, 'unit', true)
      draft.table.quantityShowsUnit = true
    })

    // ASSERT
    expect(screen.queryByText('Unit')).not.toBeInTheDocument()
    expect(screen.getByText('case')).toBeInTheDocument()
    expect(screen.getByText('10')).toBeInTheDocument()
  })
})

describe('amount includes tax', () => {
  it('shows the exclusive line amount by default', () => {
    // ARRANGE
    renderDocument()

    // ASSERT
    expect(screen.getByText('JMD 94,500.00')).toBeInTheDocument()
    expect(screen.queryByText('JMD 106,500.00')).not.toBeInTheDocument()
  })

  it('adds the line tax to the amount exactly', () => {
    // ARRANGE — 94,500.00 + 12,000.00 is exact in bigint arithmetic.
    renderDocument((draft) => {
      draft.table.amountIncludesTax = true
    })

    // ASSERT
    expect(screen.getByText('JMD 106,500.00')).toBeInTheDocument()
  })

  it('adds cents without floating-point drift', () => {
    // ARRANGE — 100.07 + 0.05 would drift to 100.119999 in floating point.
    const doc = sampleDoc()
    doc.lines = [
      {
        id: 'line_cents',
        name: 'Cents check',
        description: null,
        sku: null,
        quantity: '1',
        unit: null,
        rate: 'JMD 100.07',
        discount: null,
        tax: 'JMD 0.05',
        taxRate: '5%',
        amount: 'JMD 100.07',
      },
    ]
    renderDocument((draft) => {
      draft.table.amountIncludesTax = true
    }, doc)

    // ASSERT
    expect(screen.getByText('JMD 100.12')).toBeInTheDocument()
  })
})

describe('item format', () => {
  it('renders the item name by default', () => {
    // ARRANGE
    renderDocument()

    // ASSERT
    expect(screen.getByText('Ackee (canned, case of 24)')).toBeInTheDocument()
  })

  it('substitutes the sku and description placeholders', () => {
    // ARRANGE
    renderDocument((draft) => {
      draft.table.itemFormat = '%item.name% (%item.sku%)'
    })

    // ASSERT
    expect(
      screen.getByText('Ackee (canned, case of 24) (ACKEE-24)')
    ).toBeInTheDocument()
  })

  it('escapes markup in the substituted item text', () => {
    // ARRANGE
    const doc = sampleDoc()
    doc.lines[0]!.name = '<script>alert(1)</script>'
    const { container } = renderDocument(undefined, doc)

    // ASSERT — React text nodes escape; no live script tag survives.
    expect(container.innerHTML).toContain('&lt;script&gt;')
    expect(container.innerHTML).not.toContain('<script>alert(1)')
  })

  it('falls back to the item name when the format renders empty', () => {
    // ARRANGE — the only line has no sku, so a sku-only format is blank.
    const doc = sampleDoc()
    doc.lines = [
      {
        id: 'line_nosku',
        name: 'No sku item',
        description: null,
        sku: null,
        quantity: '1',
        unit: null,
        rate: 'JMD 10.00',
        discount: null,
        tax: null,
        taxRate: null,
        amount: 'JMD 10.00',
      },
    ]
    renderDocument((draft) => {
      draft.table.itemFormat = '%item.sku%'
    }, doc)

    // ASSERT
    expect(screen.getByText('No sku item')).toBeInTheDocument()
  })
})

describe('item custom-field columns', () => {
  it('renders custom columns with header labels and line values', () => {
    const doc = sampleDoc()
    doc.customColumns = [{ key: 'origin', label: 'Origin label' }]
    doc.lines[0] = {
      ...doc.lines[0],
      customFields: { origin: 'Origin value 42' },
    }
    renderDocument(undefined, doc)

    expect(screen.getByText('Origin label')).toBeInTheDocument()
    expect(screen.getByText('Origin value 42')).toBeInTheDocument()
  })

  it('shows an em dash for lines without an item value, never blank', () => {
    const doc = sampleDoc()
    doc.customColumns = [{ key: 'origin', label: 'Origin label' }]
    doc.lines[0] = {
      ...doc.lines[0],
      customFields: { origin: 'Origin value 42' },
    }
    const second = doc.lines[1]
    if (second) doc.lines[1] = { ...second, customFields: {} }
    const { container } = renderDocument(undefined, doc)

    const row = screen.getByText('Origin value 42').closest('tr')
    expect(row).not.toBeNull()
    const dashes = within(row?.parentElement as HTMLElement).getAllByText(
      '\u2014'
    )
    expect(dashes.length).toBeGreaterThan(0)
    expect(container.querySelector('td:empty')).toBeNull()
  })

  it('hides custom columns when the toggle is off', () => {
    const doc = sampleDoc()
    doc.customColumns = [{ key: 'origin', label: 'Origin label' }]
    doc.lines[0] = {
      ...doc.lines[0],
      customFields: { origin: 'Origin value 42' },
    }
    renderDocument((draft) => {
      draft.table.showCustomFieldColumns = false
    }, doc)

    expect(screen.queryByText('Origin label')).not.toBeInTheDocument()
    expect(screen.queryByText('Origin value 42')).not.toBeInTheDocument()
  })
})

describe('time-line labels', () => {
  function timeLabels(draft: DocumentTemplateSettings) {
    draft.table.timeLabels.item = 'Task'
    draft.table.timeLabels.hours = 'Hrs'
  }

  it('shows the billed hours under a time line and nowhere else', () => {
    const doc = sampleDoc()
    doc.lines[0] = { ...doc.lines[0], source: 'time', hours: '6.5' }
    renderDocument(timeLabels, doc)

    const timeRow = screen.getByText('6.5 Hrs').closest('tr')
    expect(timeRow?.getAttribute('data-source')).toBe('time')
    expect(screen.getAllByText(/Hrs/)).toHaveLength(1)
  })

  it('keeps the item header on an invoice that mixes time and items', () => {
    const doc = sampleDoc()
    doc.lines[0] = { ...doc.lines[0], source: 'time', hours: '2' }
    renderDocument(timeLabels, doc)

    expect(
      screen.queryByRole('columnheader', { name: 'Task' })
    ).not.toBeInTheDocument()
  })

  it('relabels the item header when every line is time', () => {
    const doc = sampleDoc()
    doc.lines = doc.lines.map((line) => ({
      ...line,
      source: 'time' as const,
      hours: '1',
    }))
    renderDocument(timeLabels, doc)

    expect(
      screen.getByRole('columnheader', { name: 'Task' })
    ).toBeInTheDocument()
  })

  it('omits the hours line when a time line has no hours', () => {
    const doc = sampleDoc()
    doc.lines[0] = { ...doc.lines[0], source: 'time' }
    renderDocument(timeLabels, doc)

    expect(screen.queryByText(/Hrs/)).not.toBeInTheDocument()
  })

  it('leaves non-time lines without time markers', () => {
    const doc = sampleDoc()
    const { container } = renderDocument(undefined, doc)

    expect(container.querySelectorAll('tr[data-source="time"]').length).toBe(0)
  })
})
