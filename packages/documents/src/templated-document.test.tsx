import { render, screen, within } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { describe, expect, it } from 'vitest'
import { DEFAULT_BRANDING } from '@876/core/branding'
import type {
  DocumentTemplateLayoutKey,
  DocumentTemplateSettings,
} from '@876/core/document-templates'
import { resolveDocumentTemplate } from '@876/core/document-templates'

import { sampleDocumentFor } from './sample-document'
import { stripCurrencyPrefix } from './regions/shared'
import { TemplatedDocument } from './templated-document'
import type { TemplatedDocumentData } from './types'

function settings(
  overrides?: (draft: DocumentTemplateSettings) => void,
  layout: DocumentTemplateLayoutKey = 'standard'
): DocumentTemplateSettings {
  const resolved = resolveDocumentTemplate(layout, 'invoice', {})
  const draft = structuredClone(resolved)
  overrides?.(draft)
  return draft
}

function sampleDoc(): TemplatedDocumentData {
  return sampleDocumentFor('invoice')
}

function renderDocument(
  input?: (draft: DocumentTemplateSettings) => void,
  doc?: TemplatedDocumentData,
  imageUrls?: Record<string, string>
) {
  return render(
    <TemplatedDocument
      documentType="invoice"
      layout="standard"
      settings={settings(input)}
      branding={DEFAULT_BRANDING}
      document={doc ?? sampleDoc()}
      imageUrls={imageUrls}
    />
  )
}

describe('TemplatedDocument layouts', () => {
  const layouts: DocumentTemplateLayoutKey[] = [
    'standard',
    'european',
    'spreadsheet',
    'elegant',
    'retail',
  ]
  for (const layout of layouts) {
    it(`renders the ${layout} layout`, () => {
      // ARRANGE
      const { container } = render(
        <TemplatedDocument
          documentType="invoice"
          layout={layout}
          settings={settings(undefined, layout)}
          branding={DEFAULT_BRANDING}
          document={sampleDoc()}
        />
      )

      // ASSERT
      expect(
        container.querySelector(`article[data-layout="${layout}"]`)
      ).not.toBeNull()
      expect(screen.getByText('INVOICE')).toBeInTheDocument()

      // AFTER — testing-library performs cleanup.
    })
  }
})

describe('TemplatedDocument sections', () => {
  it('omits a hidden detail field', () => {
    // ARRANGE
    render(
      <TemplatedDocument
        documentType="invoice"
        layout="standard"
        settings={settings((draft) => {
          draft.documentDetails.fields = draft.documentDetails.fields.map(
            (field) =>
              field.key === 'date' ? { ...field, show: false } : field
          )
        })}
        branding={DEFAULT_BRANDING}
        document={sampleDoc()}
      />
    )

    // ASSERT
    expect(screen.queryByText('Invoice Date')).not.toBeInTheDocument()
    expect(screen.getByText('INV-2026-001')).toBeInTheDocument()
  })

  it('shows a renamed detail label', () => {
    // ARRANGE
    render(
      <TemplatedDocument
        documentType="invoice"
        layout="standard"
        settings={settings((draft) => {
          draft.documentDetails.fields = draft.documentDetails.fields.map(
            (field) =>
              field.key === 'number'
                ? { ...field, label: 'Invoice No.' }
                : field
          )
        })}
        branding={DEFAULT_BRANDING}
        document={sampleDoc()}
      />
    )

    // ASSERT
    expect(screen.getByText('Invoice No.')).toBeInTheDocument()
  })

  it('renders table columns in configured order', () => {
    // ARRANGE
    const keys = [
      'unit',
      'tax',
      'tax-percent',
      'rate',
      'quantity',
      'line-number',
      'item',
      'discount',
      'amount',
    ] as const
    render(
      <TemplatedDocument
        documentType="invoice"
        layout="standard"
        settings={settings((draft) => {
          for (const column of draft.table.columns) column.show = true
          draft.table.columns.sort(
            (a, b) => keys.indexOf(a.key) - keys.indexOf(b.key)
          )
        })}
        branding={DEFAULT_BRANDING}
        document={sampleDoc()}
      />
    )

    // ACT
    const headers = screen
      .getAllByRole('columnheader')
      .map((header) => header.textContent)

    // ASSERT — header order follows the configured column order.
    expect(headers).toEqual([
      'Unit',
      'Tax',
      'Tax %',
      'Rate',
      'Qty',
      '#',
      'Item & Description',
      'Discount',
      'Amount',
    ])
  })

  it('omits a hidden table column', () => {
    // ARRANGE
    render(
      <TemplatedDocument
        documentType="invoice"
        layout="standard"
        settings={settings()}
        branding={DEFAULT_BRANDING}
        document={sampleDoc()}
      />
    )

    // ASSERT — unit is hidden in the standard defaults.
    expect(
      screen.queryByRole('columnheader', { name: 'Unit' })
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('columnheader', { name: 'Item & Description' })
    ).toBeInTheDocument()
  })

  it('substitutes placeholders in header content', () => {
    // ARRANGE
    render(
      <TemplatedDocument
        documentType="invoice"
        layout="standard"
        settings={settings((draft) => {
          draft.header.show = true
          draft.header.content = 'From %organization.name% — thank you'
        })}
        branding={DEFAULT_BRANDING}
        document={sampleDoc()}
      />
    )

    // ASSERT
    expect(
      screen.getByText('From Island Fresh Foods Ltd. — thank you')
    ).toBeInTheDocument()
  })

  it('renders the footer page number when enabled', () => {
    // ARRANGE
    render(
      <TemplatedDocument
        documentType="invoice"
        layout="standard"
        settings={settings()}
        branding={DEFAULT_BRANDING}
        document={sampleDoc()}
      />
    )

    // ASSERT
    expect(screen.getByText('Page 1 of 1')).toBeInTheDocument()
  })

  it('omits the footer page number when disabled', () => {
    // ARRANGE
    render(
      <TemplatedDocument
        documentType="invoice"
        layout="standard"
        settings={settings((draft) => {
          draft.footer.content = ''
          draft.footer.showPageNumber = false
        })}
        branding={DEFAULT_BRANDING}
        document={sampleDoc()}
      />
    )

    // ASSERT
    expect(screen.queryByText('Page 1 of 1')).not.toBeInTheDocument()
  })

  it('hides the logo when the template disables it', () => {
    // ARRANGE
    const data = sampleDoc()
    data.seller = { ...data.seller, logoUrl: 'https://cdn.876.test/logo.png' }
    const { container } = render(
      <TemplatedDocument
        documentType="invoice"
        layout="standard"
        settings={settings((draft) => {
          draft.organization.showLogo = false
        })}
        branding={DEFAULT_BRANDING}
        document={data}
      />
    )

    // ASSERT
    expect(container.querySelector('img')).not.toBeInTheDocument()
  })

  it('shows the configured bill-to label', () => {
    // ARRANGE
    render(
      <TemplatedDocument
        documentType="invoice"
        layout="standard"
        settings={settings((draft) => {
          draft.customer.billToLabel = 'Billed To'
        })}
        branding={DEFAULT_BRANDING}
        document={sampleDoc()}
      />
    )

    // ASSERT
    expect(screen.getByText('Billed To')).toBeInTheDocument()
  })

  it('hides the ship-to block by default', () => {
    // ARRANGE
    render(
      <TemplatedDocument
        documentType="invoice"
        layout="standard"
        settings={settings()}
        branding={DEFAULT_BRANDING}
        document={sampleDoc()}
      />
    )

    // ASSERT
    expect(screen.queryByText('Ship To')).not.toBeInTheDocument()
  })

  it('hides the totals section when disabled', () => {
    // ARRANGE
    const { container } = render(
      <TemplatedDocument
        documentType="quote"
        layout="standard"
        settings={settings((draft) => {
          draft.totals.show = false
        })}
        branding={DEFAULT_BRANDING}
        document={sampleDocumentFor('quote')}
      />
    )

    // ASSERT — the title-block callout is gone with the quote's null balance,
    // and no totals rows render.
    expect(container.textContent).not.toContain('Sub Total')
    expect(within(container as HTMLElement).queryByText('Total')).toBeNull()
  })

  it('shows payment details when enabled', () => {
    // ARRANGE
    render(
      <TemplatedDocument
        documentType="invoice"
        layout="standard"
        settings={settings()}
        branding={DEFAULT_BRANDING}
        document={sampleDoc()}
      />
    )

    // ASSERT
    expect(screen.getByText('Payments received')).toBeInTheDocument()
  })

  it('hides payment details when disabled', () => {
    // ARRANGE
    render(
      <TemplatedDocument
        documentType="invoice"
        layout="standard"
        settings={settings((draft) => {
          draft.totals.showPaymentDetails = false
        })}
        branding={DEFAULT_BRANDING}
        document={sampleDoc()}
      />
    )

    // ASSERT
    expect(screen.queryByText('Payments received')).not.toBeInTheDocument()
    expect(screen.queryByText('Credits applied')).not.toBeInTheDocument()
  })

  it('renders the amount in words when enabled', () => {
    // ARRANGE
    render(
      <TemplatedDocument
        documentType="invoice"
        layout="standard"
        settings={settings((draft) => {
          draft.totals.showAmountInWords = true
        })}
        branding={DEFAULT_BRANDING}
        document={sampleDoc()}
      />
    )

    // ASSERT
    expect(
      screen.getByText(
        'Two hundred and seventy-seven thousand seven hundred and fifty dollars'
      )
    ).toBeInTheDocument()
  })

  it('renders the tax summary when enabled', () => {
    // ARRANGE
    render(
      <TemplatedDocument
        documentType="invoice"
        layout="standard"
        settings={settings((draft) => {
          draft.totals.showTaxSummary = true
        })}
        branding={DEFAULT_BRANDING}
        document={sampleDoc()}
      />
    )

    // ASSERT
    expect(screen.getByText('GCT 15% (15%)')).toBeInTheDocument()
  })

  it('shows configured notes and terms labels', () => {
    // ARRANGE
    render(
      <TemplatedDocument
        documentType="invoice"
        layout="standard"
        settings={settings((draft) => {
          draft.otherDetails.notes.label = 'Delivery notes'
          draft.otherDetails.terms.label = 'Payment terms'
        })}
        branding={DEFAULT_BRANDING}
        document={sampleDoc()}
      />
    )

    // ASSERT
    expect(screen.getByText('Delivery notes')).toBeInTheDocument()
    expect(screen.getByText('Payment terms')).toBeInTheDocument()
  })

  it('omits the signature image when no URL is resolved', () => {
    // ARRANGE
    const { container } = render(
      <TemplatedDocument
        documentType="invoice"
        layout="standard"
        settings={settings((draft) => {
          draft.otherDetails.signature.show = true
          draft.otherDetails.signature.label = 'Signed'
          draft.otherDetails.signature.imageFileId = 'file_sig1'
        })}
        branding={DEFAULT_BRANDING}
        document={sampleDoc()}
      />
    )

    // ASSERT
    expect(screen.getByText('Signed')).toBeInTheDocument()
    expect(container.querySelector('img')).not.toBeInTheDocument()
  })

  it('renders the signature image when a URL is resolved', () => {
    // ARRANGE
    render(
      <TemplatedDocument
        documentType="invoice"
        layout="standard"
        settings={settings((draft) => {
          draft.otherDetails.signature.show = true
          draft.otherDetails.signature.label = 'Signed'
          draft.otherDetails.signature.imageFileId = 'file_sig1'
        })}
        branding={DEFAULT_BRANDING}
        document={sampleDoc()}
        imageUrls={{ file_sig1: 'https://cdn.876.test/sig.png' }}
      />
    )

    // ASSERT
    expect(screen.getByAltText('Signed')).toHaveAttribute(
      'src',
      'https://cdn.876.test/sig.png'
    )
  })

  it('renders the payment stub for invoices when enabled', () => {
    // ARRANGE
    render(
      <TemplatedDocument
        documentType="invoice"
        layout="standard"
        settings={settings((draft) => {
          draft.general.includePaymentStub = true
        })}
        branding={DEFAULT_BRANDING}
        document={sampleDoc()}
      />
    )

    // ASSERT
    expect(screen.getByText(/Amount enclosed/)).toBeInTheDocument()
  })

  it('never renders the payment stub for non-invoice documents', () => {
    // ARRANGE
    render(
      <TemplatedDocument
        documentType="quote"
        layout="standard"
        settings={settings((draft) => {
          draft.general.includePaymentStub = true
        })}
        branding={DEFAULT_BRANDING}
        document={sampleDocumentFor('quote')}
      />
    )

    // ASSERT
    expect(screen.queryByText(/Amount enclosed/)).not.toBeInTheDocument()
  })

  it('exposes the brand accent as a CSS variable on the root', () => {
    // ARRANGE
    const { container } = render(
      <TemplatedDocument
        documentType="invoice"
        layout="standard"
        settings={settings()}
        branding={DEFAULT_BRANDING}
        document={sampleDoc()}
      />
    )

    // ACT
    const root = container.querySelector('article') as HTMLElement

    // ASSERT
    expect(root.style.getPropertyValue('--brand-accent')).toBe(
      DEFAULT_BRANDING.accentColor
    )
    expect(root.style.getPropertyValue('--document-accent')).toBe(
      'var(--brand-accent)'
    )
  })

  it('lets the template accent color override the brand', () => {
    // ARRANGE
    const { container } = render(
      <TemplatedDocument
        documentType="invoice"
        layout="standard"
        settings={settings((draft) => {
          draft.general.accentColor = '#e11d48'
        })}
        branding={DEFAULT_BRANDING}
        document={sampleDoc()}
      />
    )

    // ASSERT
    const root = container.querySelector('article') as HTMLElement
    expect(root.style.getPropertyValue('--document-accent')).toBe('#e11d48')
  })

  it('renders script text in header content as literal text', () => {
    // ARRANGE
    const { container } = render(
      <TemplatedDocument
        documentType="invoice"
        layout="standard"
        settings={settings((draft) => {
          draft.header.show = true
          draft.header.content = '<script>alert("header")</script>'
        })}
        branding={DEFAULT_BRANDING}
        document={sampleDoc()}
      />
    )

    // ASSERT
    expect(
      screen.getByText('<script>alert("header")</script>')
    ).toBeInTheDocument()
    expect(container.querySelector('script')).toBeNull()
  })

  it('renders script text in a line name as literal text', () => {
    // ARRANGE
    const data = sampleDoc()
    data.lines = [
      {
        ...data.lines[0],
        id: 'line_x',
        name: '<script>alert("line")</script>',
        description: null,
      },
    ]
    const { container } = render(
      <TemplatedDocument
        documentType="invoice"
        layout="standard"
        settings={settings()}
        branding={DEFAULT_BRANDING}
        document={data}
      />
    )

    // ASSERT
    expect(
      screen.getByText('<script>alert("line")</script>')
    ).toBeInTheDocument()
    expect(container.querySelector('script')).toBeNull()
  })
})

describe('stripCurrencyPrefix', () => {
  it('strips a leading alpha currency code', () => {
    expect(stripCurrencyPrefix('JMD 12,500.00')).toBe('12,500.00')
  })

  it('strips a leading currency symbol', () => {
    expect(stripCurrencyPrefix('$10.00')).toBe('10.00')
  })

  it('leaves a bare amount untouched', () => {
    expect(stripCurrencyPrefix('12,500.00')).toBe('12,500.00')
  })
})

describe('TemplatedDocument optional amount columns', () => {
  function withColumns(show: boolean) {
    return settings((draft) => {
      for (const column of draft.table.columns)
        if (column.key === 'discount' || column.key === 'tax')
          column.show = show
    })
  }

  it('hides discount and tax columns when no line carries a value', () => {
    // ARRANGE
    const data = sampleDoc()
    data.lines = data.lines.map((line) => ({
      ...line,
      discount: null,
      tax: null,
    }))

    // ACT
    render(
      <TemplatedDocument
        documentType="invoice"
        layout="standard"
        settings={withColumns(true)}
        branding={DEFAULT_BRANDING}
        document={data}
      />
    )

    // ASSERT
    expect(screen.queryByRole('columnheader', { name: 'Discount' })).toBeNull()
    expect(screen.queryByRole('columnheader', { name: 'Tax' })).toBeNull()
  })

  it('shows a column the template enables once a line carries a value', () => {
    // ARRANGE
    const data = sampleDoc()
    data.lines = data.lines.map((line, index) => ({
      ...line,
      discount: index === 0 ? '$10.00' : null,
      tax: null,
    }))

    // ACT
    render(
      <TemplatedDocument
        documentType="invoice"
        layout="standard"
        settings={withColumns(true)}
        branding={DEFAULT_BRANDING}
        document={data}
      />
    )

    // ASSERT
    expect(
      screen.getByRole('columnheader', { name: 'Discount' })
    ).toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Tax' })).toBeNull()
  })

  it('keeps a column hidden when the template hides it, even with values', () => {
    // ARRANGE
    const data = sampleDoc()
    data.lines = data.lines.map((line) => ({ ...line, tax: '$1.00' }))

    // ACT
    render(
      <TemplatedDocument
        documentType="invoice"
        layout="standard"
        settings={withColumns(false)}
        branding={DEFAULT_BRANDING}
        document={data}
      />
    )

    // ASSERT
    expect(screen.queryByRole('columnheader', { name: 'Tax' })).toBeNull()
  })
})

describe('TemplatedDocument Powered-by mark', () => {
  it('omits the mark by default', () => {
    render(
      <TemplatedDocument
        documentType="invoice"
        layout="standard"
        settings={settings()}
        branding={DEFAULT_BRANDING}
        document={sampleDoc()}
      />
    )

    expect(screen.queryByText('Powered by 876')).not.toBeInTheDocument()
  })

  it.each(['standard', 'retail'] as const)(
    'shows the mark on the %s layout when the organization opts in',
    (layout) => {
      render(
        <TemplatedDocument
          documentType="invoice"
          layout={layout}
          settings={settings(undefined, layout)}
          branding={{ ...DEFAULT_BRANDING, showPoweredBy: true }}
          document={sampleDoc()}
        />
      )

      expect(screen.getByText('Powered by 876')).toHaveClass(
        'd876-doc__powered-by'
      )
    }
  )
})

describe('status stamp', () => {
  it('renders no stamp by default even when status data exists', () => {
    // ARRANGE
    const doc = sampleDoc()
    doc.status = { label: 'Paid', tone: 'paid' }
    renderDocument(undefined, doc)

    // ASSERT
    expect(screen.queryByLabelText('Status: Paid')).not.toBeInTheDocument()
  })

  it('stamps a paid document with the success tone', () => {
    // ARRANGE
    const doc = sampleDoc()
    doc.status = { label: 'Paid', tone: 'paid' }
    const { container } = renderDocument((draft) => {
      draft.documentDetails.statusStamp.show = true
    }, doc)

    // ASSERT
    const stamp = screen.getByLabelText('Status: Paid')
    expect(stamp).toBeInTheDocument()
    expect(stamp.className).toContain('d876-doc__stamp--success')
    expect(container.querySelector('.d876-doc__stamp')).not.toBeNull()
  })

  it('stamps an overdue document with the destructive tone', () => {
    // ARRANGE
    const doc = sampleDoc()
    doc.status = { label: 'Overdue', tone: 'overdue' }
    renderDocument((draft) => {
      draft.documentDetails.statusStamp.show = true
    }, doc)

    // ASSERT
    expect(screen.getByLabelText('Status: Overdue').className).toContain(
      'd876-doc__stamp--destructive'
    )
  })

  it('stamps void and draft documents with the muted tone', () => {
    for (const [label, tone] of [
      ['Void', 'void'],
      ['Draft', 'draft'],
    ] as const) {
      // ARRANGE
      const doc = sampleDoc()
      doc.status = { label, tone }
      const { unmount } = renderDocument((draft) => {
        draft.documentDetails.statusStamp.show = true
      }, doc)

      // ASSERT
      expect(screen.getByLabelText(`Status: ${label}`).className).toContain(
        'd876-doc__stamp--muted'
      )
      unmount()
    }
  })
})

describe('attention note', () => {
  it('renders nothing when the attention note is empty', () => {
    // ARRANGE
    const { container } = renderDocument()

    // ASSERT
    expect(container.textContent).not.toContain('Call the gatehouse')
  })

  it('renders the note above the items table with placeholders resolved', () => {
    // ARRANGE
    renderDocument((draft) => {
      draft.documentDetails.attention =
        'Call the gatehouse on arrival — %document.number%'
    })

    // ASSERT
    expect(
      screen.getByText('Call the gatehouse on arrival — INV-2026-001')
    ).toBeInTheDocument()
  })
})

describe('footer page number', () => {
  it('renders the default Page X of Y line', () => {
    // ARRANGE
    renderDocument()

    // ASSERT
    expect(screen.getByText('Page 1 of 1')).toBeInTheDocument()
  })

  it('substitutes the document number token', () => {
    // ARRANGE
    renderDocument((draft) => {
      draft.footer.pageNumber.format = '{number} · {page}/{pages}'
    })

    // ASSERT
    expect(screen.getByText('INV-2026-001 · 1/1')).toBeInTheDocument()
  })

  it('escapes markup in a custom format instead of rendering it', () => {
    // ARRANGE
    renderDocument((draft) => {
      draft.footer.pageNumber.format = '<b>{page}</b>'
    })

    // ASSERT — React renders the brackets as text, never as an element.
    expect(document.querySelector('b')).toBeNull()
    expect(screen.getByText('<b>1</b>', { exact: true })).toBeInTheDocument()
  })

  it('hides the line when the page number is switched off', () => {
    // ARRANGE
    renderDocument((draft) => {
      draft.footer.showPageNumber = false
      draft.footer.pageNumber.show = false
    })

    // ASSERT
    expect(screen.queryByText('Page 1 of 1')).not.toBeInTheDocument()
  })

  it('aligns the line to the configured position', () => {
    // ARRANGE
    renderDocument((draft) => {
      draft.footer.pageNumber.position = 'right'
    })

    // ASSERT
    expect(screen.getByText('Page 1 of 1').style.textAlign).toBe('right')
  })
})

describe('A5 paper', () => {
  it('constrains the preview to 148mm in portrait', () => {
    // ARRANGE
    const { container } = renderDocument((draft) => {
      draft.general.paperSize = 'a5'
    })

    // ASSERT — jsdom drops physical units from the parsed style
    // declaration, so assert on the serialized attribute instead.
    expect(
      container.querySelector('.d876-doc')?.getAttribute('style') ?? ''
    ).toContain('148mm')
  })

  it('constrains the preview to 210mm in landscape', () => {
    // ARRANGE
    const { container } = renderDocument((draft) => {
      draft.general.paperSize = 'a5'
      draft.general.orientation = 'landscape'
    })

    // ASSERT — jsdom drops physical units from the parsed style
    // declaration, so assert on the serialized attribute instead.
    expect(
      container.querySelector('.d876-doc')?.getAttribute('style') ?? ''
    ).toContain('210mm')
  })
})

describe('background image fit', () => {
  function withBackground(position: 'stretch' | 'fit') {
    return renderDocument(
      (draft) => {
        draft.general.backgroundImageFileId = 'file_background1'
        draft.general.backgroundImagePosition = position
      },
      sampleDocumentFor('invoice'),
      { file_background1: 'data:image/png;base64,aaaa' }
    )
  }

  it('stretches the background to fill the page exactly', () => {
    // ARRANGE
    const { container } = withBackground('stretch')

    // ASSERT
    expect(container.querySelector('.d876-doc')).toHaveStyle({
      backgroundSize: '100% 100%',
    })
  })

  it('fits the whole background image with contain', () => {
    // ARRANGE
    const { container } = withBackground('fit')

    // ASSERT
    expect(container.querySelector('.d876-doc')).toHaveStyle({
      backgroundSize: 'contain',
    })
  })
})

describe('annexure content page', () => {
  it('renders written annexure content on its own final page', () => {
    // ARRANGE
    renderDocument((draft) => {
      draft.otherDetails.annexureContent =
        'By-law 1: %customer.name% pays on time.'
    })

    // ASSERT — placeholders resolve and the page-break class owns the page.
    const page = document.querySelector('.d876-doc__annexure-page')
    expect(page).toBeInTheDocument()
    expect(page).toHaveTextContent(
      'By-law 1: Seaside Hotel & Spa pays on time.'
    )
  })

  it('omits the annexure page when no written content is set', () => {
    // ARRANGE
    renderDocument()

    // ASSERT
    expect(
      document.querySelector('.d876-doc__annexure-page')
    ).not.toBeInTheDocument()
  })
})

describe('additional signature', () => {
  it('hides the second signature by default', () => {
    // ARRANGE
    renderDocument((draft) => {
      draft.otherDetails.signature.show = true
    })

    // ASSERT
    expect(screen.getByText('Authorized Signature')).toBeInTheDocument()
    expect(screen.queryByText('Authorised by')).not.toBeInTheDocument()
  })

  it('renders both signatures side by side when enabled', () => {
    // ARRANGE
    renderDocument((draft) => {
      draft.otherDetails.signature.show = true
      draft.otherDetails.additionalSignature.show = true
    })

    // ASSERT
    const row = document.querySelector('.d876-doc__signatures')
    expect(row).toBeInTheDocument()
    expect(row).toHaveTextContent('Authorized Signature')
    expect(row).toHaveTextContent('Authorised by')
  })

  it('renders the additional signature image when resolved', () => {
    // ARRANGE
    renderDocument(
      (draft) => {
        draft.otherDetails.additionalSignature.show = true
        draft.otherDetails.additionalSignature.imageFileId = 'file_sig2'
      },
      sampleDocumentFor('invoice'),
      { file_sig2: 'data:image/png;base64,aaaa' }
    )

    // ASSERT
    expect(screen.getByAltText('Authorised by')).toHaveAttribute(
      'src',
      'data:image/png;base64,aaaa'
    )
  })
})

describe('online payment link', () => {
  function withPaymentUrl(toggle: boolean, url: string | null) {
    const doc = sampleDocumentFor('invoice')
    doc.paymentUrl = url
    return renderDocument((draft) => {
      draft.otherDetails.showPaymentLink = toggle
    }, doc)
  }

  it('links to the payment URL with the configured label', () => {
    // ARRANGE
    withPaymentUrl(true, 'https://pay.example/INV-1')

    // ASSERT
    const link = screen.getByRole('link', { name: 'Pay online' })
    expect(link).toHaveAttribute('href', 'https://pay.example/INV-1')
  })

  it('stays hidden without a payment URL from the presentation', () => {
    // ARRANGE
    withPaymentUrl(true, null)

    // ASSERT
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('stays hidden while the toggle is off', () => {
    // ARRANGE
    withPaymentUrl(false, 'https://pay.example/INV-1')

    // ASSERT
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('uses a custom payment link label', () => {
    // ARRANGE
    const doc = sampleDocumentFor('invoice')
    doc.paymentUrl = 'https://pay.example/INV-1'
    renderDocument((draft) => {
      draft.otherDetails.showPaymentLink = true
      draft.otherDetails.paymentLinkLabel = 'Pay now'
    }, doc)

    // ASSERT
    expect(screen.getByRole('link', { name: 'Pay now' })).toBeInTheDocument()
  })
})
