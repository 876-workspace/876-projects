import type {
  DocumentDetailFieldKey,
  DocumentTemplateLayoutKey,
  DocumentTemplateSettings,
  DocumentTemplateType,
  TableColumnKey,
} from './schema.js'

export type DocumentTemplateFamily =
  'essentials' | 'ledger' | 'modern' | 'signature' | 'receipt'

export const DOCUMENT_TEMPLATE_FAMILIES = [
  'essentials',
  'ledger',
  'modern',
  'signature',
  'receipt',
] as const satisfies readonly DocumentTemplateFamily[]

export const DOCUMENT_TEMPLATE_FAMILY_LABELS: Record<
  DocumentTemplateFamily,
  string
> = {
  essentials: 'Essentials',
  ledger: 'Ledger',
  modern: 'Modern',
  signature: 'Signature',
  receipt: 'Receipt',
}

/**
 * Where each page region sits. Plain data only: `header`/`details` choose an
 * arrangement, `table`/`totals` choose a variant, and the remaining fields
 * record density and emphasis. The renderer branches on descriptor values,
 * never on a layout key.
 */
export interface LayoutStructure {
  header:
    | 'org-left'
    | 'title-left'
    | 'counter'
    | 'split'
    | 'centered'
    | 'band'
    | 'margin'
  details: 'beside-title' | 'below-bill-to' | 'strip' | 'panel' | 'grid'
  /** `dense` renders item and description in separate columns. */
  table: 'standard' | 'ledger' | 'dense'
  totals: 'right' | 'full'
  /** `tight` is minimum spacing for very long item lists. */
  density: 'normal' | 'compact' | 'tight'
  titleStyle: 'plain' | 'watermark'
  approvalBoxes: boolean
  /** Column headings take the template accent colour. */
  accentHeadings: boolean
  /** Footer carries the organization contact line. */
  footerContact: boolean
  /** Thermal widths. */
  receipt: boolean
  typography: 'sans' | 'serif'
}

export interface DocumentTemplateLayout {
  key: DocumentTemplateLayoutKey
  label: string
  family: DocumentTemplateFamily
  /** Document types this layout may be selected for. */
  documentTypes: readonly DocumentTemplateType[]
  structure: LayoutStructure
}

const ALL_TYPES = [
  'invoice',
  'quote',
  'sales-receipt',
  'credit-note',
  'payment-receipt',
  'customer-statement',
] as const satisfies readonly DocumentTemplateType[]

const STANDARD_STRUCTURE: LayoutStructure = {
  header: 'org-left',
  details: 'beside-title',
  table: 'standard',
  totals: 'right',
  density: 'normal',
  titleStyle: 'plain',
  approvalBoxes: false,
  accentHeadings: false,
  footerContact: false,
  receipt: false,
  typography: 'sans',
}

const CORE_TYPES = [
  'invoice',
  'quote',
  'credit-note',
] as const satisfies readonly DocumentTemplateType[]

const CORE_AND_STATEMENT_TYPES = [
  ...CORE_TYPES,
  'customer-statement',
] as const satisfies readonly DocumentTemplateType[]

/**
 * The built-in layout gallery in our own families. A layout fixes the
 * arrangement; every visual value on top of it is a template setting.
 * Keys are durable (persisted); labels are display names.
 */
export const DOCUMENT_TEMPLATE_LAYOUTS: readonly DocumentTemplateLayout[] = [
  {
    key: 'standard',
    label: 'Classic',
    family: 'essentials',
    documentTypes: ALL_TYPES,
    structure: STANDARD_STRUCTURE,
  },
  {
    key: 'european',
    label: 'Continental',
    family: 'essentials',
    documentTypes: ALL_TYPES,
    structure: {
      ...STANDARD_STRUCTURE,
      header: 'title-left',
    },
  },
  {
    key: 'mirrored',
    label: 'Counter',
    family: 'essentials',
    documentTypes: [...CORE_TYPES],
    structure: {
      ...STANDARD_STRUCTURE,
      header: 'counter',
      details: 'below-bill-to',
      approvalBoxes: true,
    },
  },
  {
    key: 'total-first',
    label: 'Headline',
    family: 'essentials',
    documentTypes: [...CORE_TYPES],
    structure: {
      ...STANDARD_STRUCTURE,
      details: 'below-bill-to',
      totals: 'full',
    },
  },
  {
    key: 'spreadsheet',
    label: 'Ledger',
    family: 'ledger',
    documentTypes: ['invoice', 'quote', 'credit-note', 'customer-statement'],
    structure: {
      ...STANDARD_STRUCTURE,
      details: 'grid',
      table: 'ledger',
      density: 'compact',
    },
  },
  {
    key: 'ledger-plus',
    label: 'Ledger Plus',
    family: 'ledger',
    documentTypes: [...CORE_AND_STATEMENT_TYPES],
    structure: {
      ...STANDARD_STRUCTURE,
      details: 'grid',
      table: 'ledger',
      totals: 'full',
    },
  },
  {
    key: 'ledger-lite',
    label: 'Ledger Lite',
    family: 'ledger',
    documentTypes: [...CORE_AND_STATEMENT_TYPES],
    structure: {
      ...STANDARD_STRUCTURE,
      details: 'grid',
    },
  },
  {
    key: 'ledger-compact',
    label: 'Ledger Compact',
    family: 'ledger',
    documentTypes: [...CORE_AND_STATEMENT_TYPES],
    structure: {
      ...STANDARD_STRUCTURE,
      details: 'grid',
      table: 'ledger',
      density: 'tight',
    },
  },
  {
    key: 'strip',
    label: 'Strip',
    family: 'modern',
    documentTypes: [...CORE_AND_STATEMENT_TYPES],
    structure: {
      ...STANDARD_STRUCTURE,
      header: 'split',
      details: 'strip',
    },
  },
  {
    key: 'panel',
    label: 'Panel',
    family: 'modern',
    documentTypes: [...CORE_AND_STATEMENT_TYPES],
    structure: {
      ...STANDARD_STRUCTURE,
      header: 'split',
      details: 'panel',
    },
  },
  {
    key: 'dense',
    label: 'Dense',
    family: 'modern',
    documentTypes: [...CORE_TYPES],
    structure: {
      ...STANDARD_STRUCTURE,
      header: 'title-left',
      table: 'dense',
      density: 'compact',
    },
  },
  {
    key: 'showcase',
    label: 'Showcase',
    family: 'modern',
    documentTypes: [...CORE_TYPES],
    structure: {
      ...STANDARD_STRUCTURE,
      header: 'centered',
      details: 'strip',
      titleStyle: 'watermark',
      accentHeadings: true,
      footerContact: true,
    },
  },
  {
    key: 'elegant',
    label: 'Editorial',
    family: 'signature',
    documentTypes: ['invoice', 'quote', 'credit-note', 'customer-statement'],
    structure: {
      ...STANDARD_STRUCTURE,
      header: 'band',
      typography: 'serif',
    },
  },
  {
    key: 'band',
    label: 'Band',
    family: 'signature',
    documentTypes: [...CORE_TYPES],
    structure: {
      ...STANDARD_STRUCTURE,
      header: 'band',
    },
  },
  {
    key: 'sidebar',
    label: 'Margin',
    family: 'signature',
    documentTypes: [...CORE_TYPES],
    structure: {
      ...STANDARD_STRUCTURE,
      header: 'margin',
    },
  },
  {
    key: 'retail',
    label: 'Receipt',
    family: 'receipt',
    documentTypes: ['sales-receipt', 'payment-receipt'],
    structure: {
      ...STANDARD_STRUCTURE,
      header: 'centered',
      density: 'compact',
      receipt: true,
    },
  },
]

export function findDocumentTemplateLayout(
  key: string
): DocumentTemplateLayout | undefined {
  return DOCUMENT_TEMPLATE_LAYOUTS.find((layout) => layout.key === key)
}

/** The arrangement for a layout key; unknown keys render as `standard`. */
export function layoutStructure(key: string): LayoutStructure {
  return findDocumentTemplateLayout(key)?.structure ?? STANDARD_STRUCTURE
}

export function layoutSupportsDocumentType(
  layoutKey: DocumentTemplateLayoutKey,
  documentType: DocumentTemplateType
): boolean {
  return (
    findDocumentTemplateLayout(layoutKey)?.documentTypes.includes(
      documentType
    ) ?? false
  )
}

/** The layout every document type uses when an organization has not chosen a default template. */
export const DEFAULT_DOCUMENT_TEMPLATE_LAYOUT: DocumentTemplateLayoutKey =
  'standard'

export const DOCUMENT_TITLES: Record<DocumentTemplateType, string> = {
  invoice: 'Invoice',
  quote: 'Quote',
  'sales-receipt': 'Sales Receipt',
  'credit-note': 'Credit Note',
  'payment-receipt': 'Payment Receipt',
  'customer-statement': 'Statement of Accounts',
}

const DETAIL_FIELDS: Record<
  DocumentTemplateType,
  readonly [DocumentDetailFieldKey, string][]
> = {
  invoice: [
    ['number', 'Invoice#'],
    ['date', 'Invoice Date'],
    ['terms', 'Terms'],
    ['due-date', 'Due Date'],
    ['reference', 'Reference#'],
    ['salesperson', 'Salesperson'],
    ['subject', 'Subject'],
    ['project', 'Project'],
  ],
  quote: [
    ['number', 'Quote#'],
    ['date', 'Quote Date'],
    ['expiry-date', 'Expiry Date'],
    ['reference', 'Reference#'],
    ['salesperson', 'Salesperson'],
    ['subject', 'Subject'],
    ['project', 'Project'],
  ],
  'sales-receipt': [
    ['number', 'Receipt#'],
    ['date', 'Receipt Date'],
    ['payment-mode', 'Payment Mode'],
    ['reference', 'Reference#'],
    ['salesperson', 'Salesperson'],
  ],
  'credit-note': [
    ['number', 'Credit Note#'],
    ['date', 'Credit Date'],
    ['reference', 'Reference#'],
    ['subject', 'Subject'],
  ],
  'payment-receipt': [
    ['number', 'Payment#'],
    ['date', 'Payment Date'],
    ['payment-mode', 'Payment Mode'],
    ['reference', 'Reference#'],
  ],
  'customer-statement': [
    ['statement-period', 'Statement Period'],
    ['as-of-date', 'As Of'],
  ],
}

const TABLE_COLUMNS: readonly [TableColumnKey, string, boolean][] = [
  ['line-number', '#', true],
  ['item', 'Item & Description', true],
  ['quantity', 'Qty', true],
  ['unit', 'Unit', false],
  ['rate', 'Rate', true],
  ['discount', 'Discount', false],
  ['tax', 'Tax', false],
  ['tax-percent', 'Tax %', false],
  ['amount', 'Amount', true],
]

const DEFAULT_ADDRESS_FORMAT = [
  '%address.line1%',
  '%address.line2%',
  '%address.city% %address.state% %address.postalCode%',
  '%address.country%',
].join('\n')

const INK = '#1f2937'
const MUTED = '#6b7280'
const WHITE = '#ffffff'

function baseSettings(
  documentType: DocumentTemplateType
): DocumentTemplateSettings {
  return {
    general: {
      filenamePattern: '%document.number%',
      locale: 'en-JM',
      paperSize: 'a4',
      orientation: 'portrait',
      margins: { top: 0.7, bottom: 0.7, left: 0.55, right: 0.4 },
      fontFamily: 'inter',
      fontSize: 9,
      fontColor: INK,
      labelColor: MUTED,
      backgroundColor: WHITE,
      backgroundImageFileId: null,
      backgroundImagePosition: 'center',
      backgroundPattern: 'none',
      backgroundPatternOpacity: 0.12,
      accentColor: null,
      includePaymentStub: false,
    },
    header: {
      show: false,
      fontSize: 8,
      fontColor: MUTED,
      backgroundColor: null,
      backgroundImageFileId: null,
      backgroundPattern: 'none',
      backgroundPatternOpacity: 0.12,
      content: '',
      firstPageOnly: false,
      otherPagesContent: '',
    },
    footer: {
      show: true,
      fontSize: 6,
      fontColor: MUTED,
      backgroundColor: null,
      backgroundImageFileId: null,
      backgroundPattern: 'none',
      backgroundPatternOpacity: 0.12,
      content: '',
      showPageNumber: true,
      pageNumber: {
        show: true,
        position: 'center',
        format: 'Page {page} of {pages}',
      },
    },
    organization: {
      showLogo: true,
      logoHeight: 64,
      showName: true,
      name: { fontSize: 10, fontColor: INK },
      showAddress: true,
      addressFormat: DEFAULT_ADDRESS_FORMAT,
    },
    customer: {
      name: { fontSize: 9, fontColor: INK },
      showBillTo: true,
      billToLabel:
        documentType === 'payment-receipt' ? 'Received From' : 'Bill To',
      billingAddressFormat: DEFAULT_ADDRESS_FORMAT,
      showShipTo: false,
      shipToLabel: 'Ship To',
      shippingAddressFormat: DEFAULT_ADDRESS_FORMAT,
    },
    documentDetails: {
      showTitle: true,
      title: DOCUMENT_TITLES[documentType].toUpperCase(),
      titleStyle: { fontSize: 28, fontColor: INK },
      fields: DETAIL_FIELDS[documentType].map(([key, label]) => ({
        key,
        // The project row renders only once a project name is supplied, so it
        // stays hidden by default and changes no existing document.
        show: key !== 'project',
        label,
      })),
      showBalanceDue: true,
      showPhone: false,
      contactLabels: { phone: 'Phone' },
      statusStamp: { show: false },
      copyLabel: { show: false, text: 'Original', fontSize: 8 },
      attention: '',
      showCustomFields: true,
    },
    table: {
      columns: TABLE_COLUMNS.map(([key, label, show]) => ({
        key,
        show,
        label,
        widthPercent: null,
      })),
      statementColumns: (
        [
          ['date', 'Date'],
          ['type', 'Type'],
          ['number', 'Number'],
          ['details', 'Details'],
          ['amount', 'Amount'],
          ['payment', 'Payment'],
          ['balance', 'Balance'],
        ] as const
      ).map(([key, label]) => ({ key, label, show: true, widthPercent: null })),
      showItemDescription: true,
      showBorders: false,
      borderColor: '#e5e5e5',
      quantityShowsUnit: false,
      amountIncludesTax: false,
      itemFormat: '%item.name%',
      timeLabels: {
        item: 'Task',
        description: 'Description',
        hours: 'Hours',
        days: 'Days',
      },
      showCustomFieldColumns: true,
      customFieldColumnWidth: null,
      header: { fontSize: 9, fontColor: WHITE, backgroundColor: '#3c3d3a' },
      row: { fontSize: 9, fontColor: INK, backgroundColor: WHITE },
      description: { fontSize: 8, fontColor: MUTED },
    },
    totals: {
      show: true,
      showPaymentDetails: documentType === 'invoice',
      showAmountInWords: false,
      showCurrencySymbol: true,
      currencySymbol: 'before',
      showQuantityTotal: false,
      showTaxSummary: false,
      showTaxableAmount: false,
      subtotalLabel: 'Sub Total',
      discountLabel: 'Discount',
      shippingLabel: 'Shipping',
      adjustmentLabel: 'Adjustment',
      taxLabel: 'Tax',
      taxableAmountLabel: 'Taxable amount',
      quantityLabel: 'Quantity',
      creditsAppliedLabel: 'Credits applied',
      paymentsReceivedLabel: 'Payments received',
      refundsLabel: 'Refunds',
      writeOffLabel: 'Written off',
      retentionLabel: 'Retention',
      totalLabel: 'Total',
      balanceDueLabel: 'Balance Due',
      totalStyle: { fontSize: 9, fontColor: INK, backgroundColor: WHITE },
      balanceDueStyle: {
        fontSize: 9,
        fontColor: INK,
        backgroundColor: '#f5f4f3',
      },
    },
    otherDetails: {
      notes: { show: true, label: 'Notes', fontSize: 8 },
      terms: { show: true, label: 'Terms & Conditions', fontSize: 8 },
      showPaymentOptions: documentType === 'invoice',
      paymentOptionsLabel: 'Payment options',
      showBankDetails: false,
      bankDetailsLabel: 'Bank details',
      showQrCode: false,
      qrCodeLabel: 'Payment QR code',
      signature: {
        show: false,
        label: 'Authorized Signature',
        imageFileId: null,
      },
      additionalSignature: {
        show: false,
        label: 'Authorised by',
        imageFileId: null,
      },
      showPaymentLink: false,
      paymentLinkLabel: 'Pay online',
      annexureContent: '',
      annexures: [],
    },
    labels: {
      page: 'Page',
      of: 'of',
      paymentStubDocument: 'Invoice',
      paymentStubDueDate: 'Due date',
      paymentStubAmountDue: 'Amount due',
      paymentStubAmountEnclosed: 'Amount enclosed',
      statementOpeningBalance: 'Opening Balance',
      statementClosingBalance: 'Closing Balance',
    },
  }
}

/**
 * Built-in defaults for one layout and document type. This is the value a
 * template resolves to when nothing is stored — defaults are never persisted.
 */
export function layoutDefaults(
  layoutKey: DocumentTemplateLayoutKey,
  documentType: DocumentTemplateType
): DocumentTemplateSettings {
  const settings = baseSettings(documentType)

  switch (layoutKey) {
    case 'standard':
      return settings
    case 'european':
      return {
        ...settings,
        documentDetails: {
          ...settings.documentDetails,
          titleStyle: { fontSize: 22, fontColor: INK },
        },
        table: {
          ...settings.table,
          header: { fontSize: 9, fontColor: INK, backgroundColor: '#f3f4f6' },
        },
      }
    case 'spreadsheet':
      return {
        ...settings,
        documentDetails: {
          ...settings.documentDetails,
          titleStyle: { fontSize: 18, fontColor: INK },
        },
        table: {
          ...settings.table,
          showBorders: true,
          header: { fontSize: 8, fontColor: INK, backgroundColor: '#e5e7eb' },
          row: { fontSize: 8, fontColor: INK, backgroundColor: WHITE },
        },
      }
    case 'elegant':
      return {
        ...settings,
        general: { ...settings.general, fontFamily: 'merriweather' },
        header: {
          ...settings.header,
          show: true,
          fontColor: WHITE,
          backgroundColor: '#1e293b',
        },
        documentDetails: {
          ...settings.documentDetails,
          titleStyle: { fontSize: 30, fontColor: '#1e293b' },
        },
        table: {
          ...settings.table,
          header: { fontSize: 9, fontColor: WHITE, backgroundColor: '#1e293b' },
        },
      }
    case 'mirrored':
      return {
        ...settings,
        documentDetails: {
          ...settings.documentDetails,
          titleStyle: { fontSize: 24, fontColor: INK },
        },
        table: {
          ...settings.table,
          header: { fontSize: 9, fontColor: INK, backgroundColor: '#f3f4f6' },
        },
      }
    case 'total-first':
      return {
        ...settings,
        documentDetails: {
          ...settings.documentDetails,
          titleStyle: { fontSize: 26, fontColor: INK },
        },
      }
    case 'ledger-plus':
      return {
        ...settings,
        documentDetails: {
          ...settings.documentDetails,
          titleStyle: { fontSize: 18, fontColor: INK },
          fields: settings.documentDetails.fields.map((field) => ({
            ...field,
            show: field.show || field.key === 'project',
          })),
        },
        customer: { ...settings.customer, showShipTo: true },
        table: {
          ...settings.table,
          showBorders: true,
          header: { fontSize: 8, fontColor: INK, backgroundColor: '#e5e7eb' },
          row: { fontSize: 8, fontColor: INK, backgroundColor: WHITE },
        },
        totals: { ...settings.totals, showTaxSummary: true },
      }
    case 'ledger-lite':
      return {
        ...settings,
        documentDetails: {
          ...settings.documentDetails,
          titleStyle: { fontSize: 18, fontColor: INK },
        },
        table: {
          ...settings.table,
          showBorders: false,
          header: { fontSize: 8, fontColor: INK, backgroundColor: null },
          row: { fontSize: 8, fontColor: INK, backgroundColor: WHITE },
        },
      }
    case 'ledger-compact':
      return {
        ...settings,
        documentDetails: {
          ...settings.documentDetails,
          titleStyle: { fontSize: 16, fontColor: INK },
        },
        table: {
          ...settings.table,
          showBorders: true,
          header: { fontSize: 7, fontColor: INK, backgroundColor: '#e5e7eb' },
          row: { fontSize: 7, fontColor: INK, backgroundColor: WHITE },
          description: { fontSize: 7, fontColor: MUTED },
        },
      }
    case 'strip':
      return {
        ...settings,
        documentDetails: {
          ...settings.documentDetails,
          titleStyle: { fontSize: 20, fontColor: INK },
        },
        table: {
          ...settings.table,
          header: { fontSize: 9, fontColor: INK, backgroundColor: '#f3f4f6' },
        },
      }
    case 'panel':
      return {
        ...settings,
        documentDetails: {
          ...settings.documentDetails,
          titleStyle: { fontSize: 20, fontColor: INK },
        },
        table: {
          ...settings.table,
          header: { fontSize: 9, fontColor: INK, backgroundColor: '#f3f4f6' },
        },
      }
    case 'dense':
      return {
        ...settings,
        documentDetails: {
          ...settings.documentDetails,
          titleStyle: { fontSize: 20, fontColor: INK },
        },
        table: {
          ...settings.table,
          header: { fontSize: 8, fontColor: INK, backgroundColor: '#f3f4f6' },
          row: { fontSize: 8, fontColor: INK, backgroundColor: WHITE },
        },
      }
    case 'showcase':
      return {
        ...settings,
        organization: {
          ...settings.organization,
          addressFormat: '%address.city%, %address.country%',
        },
        documentDetails: {
          ...settings.documentDetails,
          titleStyle: { fontSize: 36, fontColor: INK },
        },
        table: {
          ...settings.table,
          header: { fontSize: 9, fontColor: INK, backgroundColor: null },
        },
      }
    case 'band':
      return {
        ...settings,
        documentDetails: {
          ...settings.documentDetails,
          titleStyle: { fontSize: 28, fontColor: INK },
        },
      }
    case 'sidebar':
      return {
        ...settings,
        documentDetails: {
          ...settings.documentDetails,
          titleStyle: { fontSize: 24, fontColor: INK },
        },
        table: {
          ...settings.table,
          header: { fontSize: 9, fontColor: INK, backgroundColor: '#f3f4f6' },
        },
      }
    case 'retail':
      return {
        ...settings,
        general: {
          ...settings.general,
          paperSize: 'receipt-80mm',
          margins: { top: 0.2, bottom: 0.2, left: 0.15, right: 0.15 },
          fontFamily: 'ubuntu-mono',
          fontSize: 8,
        },
        organization: { ...settings.organization, logoHeight: 40 },
        documentDetails: {
          ...settings.documentDetails,
          titleStyle: { fontSize: 12, fontColor: INK },
        },
        table: {
          ...settings.table,
          columns: settings.table.columns.map((column) => ({
            ...column,
            show: ['item', 'quantity', 'amount'].includes(column.key),
          })),
          showItemDescription: false,
          header: { fontSize: 8, fontColor: INK, backgroundColor: null },
        },
        footer: {
          ...settings.footer,
          showPageNumber: false,
          pageNumber: { ...settings.footer.pageNumber, show: false },
        },
      }
  }
}
