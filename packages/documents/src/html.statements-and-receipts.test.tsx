import { describe, expect, it } from 'vitest'
import { DEFAULT_BRANDING } from '@876/core/branding'
import { layoutDefaults } from '@876/core/document-templates'
import { sampleDocumentFor } from './sample-document'
import { renderDocumentHtml } from './html'
import { documentRenderRequestSchema } from './render-payload'

function invoiceHtml(
  change?: (settings: ReturnType<typeof layoutDefaults>) => void
) {
  const settings = layoutDefaults('standard', 'invoice')
  change?.(settings)
  return renderDocumentHtml({
    documentType: 'invoice',
    layout: 'standard',
    settings,
    branding: DEFAULT_BRANDING,
    document: sampleDocumentFor('invoice'),
    title: 'Invoice',
  })
}
function statementHtml(
  change?: (settings: ReturnType<typeof layoutDefaults>) => void
) {
  const settings = layoutDefaults('standard', 'customer-statement')
  change?.(settings)
  return renderDocumentHtml({
    documentType: 'customer-statement',
    layout: 'standard',
    settings,
    branding: DEFAULT_BRANDING,
    document: sampleDocumentFor('customer-statement'),
    title: 'Statement',
  })
}

describe('statement rendering', () => {
  it('renders the statement title', () => {
    expect(statementHtml()).toContain('STATEMENT OF ACCOUNTS')
  })
  it('renders the statement period as a detail field', () => {
    expect(statementHtml()).toContain('Sep 1 – Sep 30, 2026')
  })
  it('uses statement headers in their own order', () => {
    const html = statementHtml()
    expect(html.indexOf('>Date</th>')).toBeLessThan(
      html.indexOf('>Balance</th>')
    )
  })
  it('renders both opening and closing balances', () => {
    const html = statementHtml()
    expect(html).toContain('Opening Balance: JMD 75,000.00')
    expect(html).toContain('Closing Balance: JMD 252,750.00')
  })
  it('does not render invoice line headers for a statement', () => {
    expect(statementHtml()).not.toContain('Item &amp; Description</th>')
  })
  it('honors a hidden statement column', () => {
    const html = statementHtml((settings) => {
      settings.table.statementColumns.find(
        (column) => column.key === 'payment'
      )!.show = false
    })
    expect(html).not.toContain('>Payment</th>')
  })
  it('honors a renamed statement column', () => {
    const html = statementHtml((settings) => {
      settings.table.statementColumns.find(
        (column) => column.key === 'balance'
      )!.label = 'Remaining'
    })
    expect(html).toContain('>Remaining</th>')
  })
  it('reuses table border styling for statements', () => {
    expect(
      statementHtml((settings) => {
        settings.table.showBorders = true
      })
    ).toContain('d876-doc__table-bordered')
  })
})

describe('thermal and remittance HTML', () => {
  it('sets a 58mm page width', () => {
    expect(
      invoiceHtml((settings) => {
        settings.general.paperSize = 'receipt-58mm'
      })
    ).toContain('@page { size: 58mm auto;')
  })
  it('sets a 104mm page width', () => {
    expect(
      invoiceHtml((settings) => {
        settings.general.paperSize = 'receipt-104mm'
      })
    ).toContain('@page { size: 104mm auto;')
  })
  it('renders the customer in an enabled remittance stub', () => {
    const html = invoiceHtml((settings) => {
      settings.general.includePaymentStub = true
    })
    expect(html).toContain('d876-doc__payment-stub')
    expect(html).toContain('Seaside Hotel &amp; Spa')
  })
  it('renders invoice number, due date, amount due, and amount enclosed', () => {
    const html = invoiceHtml((settings) => {
      settings.general.includePaymentStub = true
    })
    expect(html).toContain('Invoice INV-2026-001')
    expect(html).toContain('Due date Oct 15, 2026')
    expect(html).toContain('Amount due JMD 177,750.00')
    expect(html).toContain('Amount enclosed:')
  })
  it('omits the stub when disabled', () => {
    expect(invoiceHtml()).not.toContain('class="d876-doc__payment-stub"')
  })
  it('uses configured remittance labels', () => {
    const html = invoiceHtml((settings) => {
      settings.general.includePaymentStub = true
      settings.labels.paymentStubAmountEnclosed = 'Cheque enclosed'
    })
    expect(html).toContain('Cheque enclosed:')
  })
  it('prevents page breaks inside the stub', () => {
    expect(invoiceHtml()).toContain('break-inside:avoid')
  })
})

describe('render request contract', () => {
  it('accepts a statement payload with display-string entries', () => {
    const settings = layoutDefaults('standard', 'customer-statement')
    const request = {
      filename: 'statement.pdf',
      payload: {
        documentType: 'customer-statement',
        layout: 'standard',
        settings,
        branding: DEFAULT_BRANDING,
        document: sampleDocumentFor('customer-statement'),
        imageDataUrls: {},
        title: 'Statement',
      },
    }
    expect(documentRenderRequestSchema.safeParse(request).success).toBe(true)
  })
  it('rejects an entry whose amount is a number', () => {
    const document = sampleDocumentFor('customer-statement')
    document.statement!.entries[0]!.amount = 100 as unknown as string
    const request = {
      filename: 'statement.pdf',
      payload: {
        documentType: 'customer-statement',
        layout: 'standard',
        settings: layoutDefaults('standard', 'customer-statement'),
        branding: DEFAULT_BRANDING,
        document,
        imageDataUrls: {},
        title: 'Statement',
      },
    }
    expect(documentRenderRequestSchema.safeParse(request).success).toBe(false)
  })
})
