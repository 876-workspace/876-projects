import { describe, expect, it } from 'vitest'

import { layoutDefaults } from './layouts.js'
import {
  PAGE_NUMBER_FORMAT_PRESETS,
  documentTemplateSettingsSchema,
  footerPageNumberVisible,
} from './schema.js'
import { DOCUMENT_DETAIL_FIELD_KEYS } from './schema.js'
import { renderPageNumberFormat } from './placeholders.js'
import { resolveDocumentTemplate } from './resolve.js'

describe('transaction-details defaults', () => {
  it('shows the balance due under the title by default', () => {
    expect(
      layoutDefaults('standard', 'invoice').documentDetails.showBalanceDue
    ).toBe(true)
  })

  it('hides the organization phone line by default', () => {
    const details = layoutDefaults('standard', 'invoice').documentDetails
    expect(details.showPhone).toBe(false)
    expect(details.contactLabels).toEqual({ phone: 'Phone' })
  })

  it('hides the status stamp by default', () => {
    expect(
      layoutDefaults('standard', 'invoice').documentDetails.statusStamp
    ).toEqual({ show: false })
  })

  it('hides the copy label by default with an Original fallback', () => {
    expect(
      layoutDefaults('standard', 'invoice').documentDetails.copyLabel
    ).toEqual({ show: false, text: 'Original', fontSize: 8 })
  })

  it('leaves the attention note empty by default', () => {
    expect(
      layoutDefaults('standard', 'invoice').documentDetails.attention
    ).toBe('')
  })

  it('registers the project detail key with a Project label', () => {
    expect(DOCUMENT_DETAIL_FIELD_KEYS).toContain('project')
    const fields = layoutDefaults('standard', 'invoice').documentDetails.fields
    expect(fields.find((field) => field.key === 'project')).toEqual({
      key: 'project',
      show: false,
      label: 'Project',
    })
  })
})

describe('page-number defaults', () => {
  it('centers a Page X of Y line by default', () => {
    expect(layoutDefaults('standard', 'invoice').footer.pageNumber).toEqual({
      show: true,
      position: 'center',
      format: 'Page {page} of {pages}',
    })
  })

  it('keeps page numbering off for the retail receipt layout', () => {
    const footer = layoutDefaults('retail', 'sales-receipt').footer
    expect(footer.showPageNumber).toBe(false)
    expect(footer.pageNumber.show).toBe(false)
  })

  it('exports the three supported format presets', () => {
    expect([...PAGE_NUMBER_FORMAT_PRESETS]).toEqual([
      '{page}',
      'Page {page} of {pages}',
      '{number} · {page}/{pages}',
    ])
  })
})

describe('table border default', () => {
  it('defaults the border colour to the current neutral', () => {
    expect(layoutDefaults('standard', 'invoice').table.borderColor).toBe(
      '#e5e5e5'
    )
  })
})

describe('legacy stored templates', () => {
  it('parses a template stored before the new fields existed', () => {
    const defaults = layoutDefaults('standard', 'invoice')
    const legacy = {
      ...defaults,
      documentDetails: {
        showTitle: defaults.documentDetails.showTitle,
        title: defaults.documentDetails.title,
        titleStyle: defaults.documentDetails.titleStyle,
        fields: defaults.documentDetails.fields,
      },
      footer: {
        show: defaults.footer.show,
        fontSize: defaults.footer.fontSize,
        fontColor: defaults.footer.fontColor,
        backgroundColor: defaults.footer.backgroundColor,
        backgroundImageFileId: defaults.footer.backgroundImageFileId,
        content: defaults.footer.content,
        showPageNumber: defaults.footer.showPageNumber,
      },
      table: {
        columns: defaults.table.columns,
        showItemDescription: defaults.table.showItemDescription,
        showBorders: defaults.table.showBorders,
        header: defaults.table.header,
        row: defaults.table.row,
        description: defaults.table.description,
      },
    }
    expect(
      documentTemplateSettingsSchema.safeParse(legacy).success
    ).toBe(true)
    const resolved = resolveDocumentTemplate('standard', 'invoice', {
      documentDetails: {},
      footer: {},
      table: {},
    })
    expect(resolved).toEqual(defaults)
  })

  it('resolves a legacy showPageNumber of false to a hidden page number', () => {
    const resolved = resolveDocumentTemplate('standard', 'invoice', {
      footer: { showPageNumber: false },
    })
    expect(resolved.footer.showPageNumber).toBe(false)
    expect(resolved.footer.pageNumber.show).toBe(false)
  })

  it('resolves a legacy showPageNumber of true to a visible page number', () => {
    const resolved = resolveDocumentTemplate('retail', 'sales-receipt', {
      footer: { showPageNumber: true },
    })
    expect(resolved.footer.pageNumber.show).toBe(true)
  })
})

describe('footerPageNumberVisible', () => {
  it('requires both the legacy flag and the page-number flag', () => {
    const base = layoutDefaults('standard', 'invoice').footer
    expect(footerPageNumberVisible(base)).toBe(true)
    expect(
      footerPageNumberVisible({ ...base, pageNumber: { ...base.pageNumber, show: false } })
    ).toBe(false)
    expect(footerPageNumberVisible({ ...base, showPageNumber: false })).toBe(
      false
    )
  })

  it('falls back to the legacy flag when the object is absent', () => {
    expect(
      footerPageNumberVisible({ showPageNumber: true, pageNumber: undefined })
    ).toBe(true)
    expect(
      footerPageNumberVisible({ showPageNumber: false, pageNumber: undefined })
    ).toBe(false)
  })
})

describe('renderPageNumberFormat', () => {
  it('substitutes the page, pages and number tokens', () => {
    expect(
      renderPageNumberFormat('{number} · {page}/{pages}', {
        page: '2',
        pages: '9',
        number: 'INV-2026-001',
      })
    ).toBe('INV-2026-001 · 2/9')
  })

  it('renders every preset without leftover tokens', () => {
    for (const preset of PAGE_NUMBER_FORMAT_PRESETS) {
      const rendered = renderPageNumberFormat(preset, {
        page: '1',
        pages: '3',
        number: 'INV-2026-001',
      })
      expect(rendered).not.toContain('{page}')
      expect(rendered).not.toContain('{pages}')
      expect(rendered).not.toContain('{number}')
    }
  })

  it('leaves an unknown token untouched so a typo stays visible', () => {
    expect(
      renderPageNumberFormat('Page {pag} of {pages}', {
        page: '1',
        pages: '3',
        number: 'INV-2026-001',
      })
    ).toBe('Page {pag} of 3')
  })

  it('renders an empty string for a missing document number', () => {
    expect(
      renderPageNumberFormat('{number} · {page}', {
        page: '1',
        pages: '2',
        number: '',
      })
    ).toBe(' · 1')
  })
})

describe('new field validation', () => {
  it('rejects an unknown page-number position', () => {
    const defaults = layoutDefaults('standard', 'invoice')
    expect(
      documentTemplateSettingsSchema.safeParse({
        ...defaults,
        footer: {
          ...defaults.footer,
          pageNumber: { show: true, position: 'bottom', format: '{page}' },
        },
      }).success
    ).toBe(false)
  })

  it('rejects a non-hex border colour', () => {
    const defaults = layoutDefaults('standard', 'invoice')
    expect(
      documentTemplateSettingsSchema.safeParse({
        ...defaults,
        table: { ...defaults.table, borderColor: 'red' },
      }).success
    ).toBe(false)
  })

  it('rejects a copy-label size outside 6–36pt', () => {
    const defaults = layoutDefaults('standard', 'invoice')
    expect(
      documentTemplateSettingsSchema.safeParse({
        ...defaults,
        documentDetails: {
          ...defaults.documentDetails,
          copyLabel: { show: true, text: 'Original', fontSize: 48 },
        },
      }).success
    ).toBe(false)
  })

  it('rejects an attention note longer than 2000 characters', () => {
    const defaults = layoutDefaults('standard', 'invoice')
    expect(
      documentTemplateSettingsSchema.safeParse({
        ...defaults,
        documentDetails: {
          ...defaults.documentDetails,
          attention: 'x'.repeat(2001),
        },
      }).success
    ).toBe(false)
  })

  it('rejects a copy-label text longer than 60 characters', () => {
    const defaults = layoutDefaults('standard', 'invoice')
    expect(
      documentTemplateSettingsSchema.safeParse({
        ...defaults,
        documentDetails: {
          ...defaults.documentDetails,
          copyLabel: { show: true, text: 'x'.repeat(61), fontSize: 8 },
        },
      }).success
    ).toBe(false)
  })
})
