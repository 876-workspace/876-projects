import { z } from 'zod'

/**
 * Customer-facing financial documents that carry a PDF/print template.
 * Values are 876-owned symbolic identifiers, so they are kebab-case.
 */
export const DOCUMENT_TEMPLATE_TYPES = [
  'invoice',
  'quote',
  'sales-receipt',
  'credit-note',
  'payment-receipt',
  'customer-statement',
] as const

export type DocumentTemplateType = (typeof DOCUMENT_TEMPLATE_TYPES)[number]

/** Thermal receipt widths are for receipts only; every other type prints a page. */
export function paperSizeAllowedForDocumentType(
  paperSize: string,
  documentType: DocumentTemplateType
): boolean {
  return (
    !paperSize.startsWith('receipt-') ||
    documentType === 'sales-receipt' ||
    documentType === 'payment-receipt'
  )
}

export const documentTemplateTypeSchema = z.enum(DOCUMENT_TEMPLATE_TYPES)

export const DOCUMENT_TEMPLATE_STATUSES = ['active', 'inactive'] as const

export type DocumentTemplateStatus = (typeof DOCUMENT_TEMPLATE_STATUSES)[number]

export const documentTemplateStatusSchema = z.enum(DOCUMENT_TEMPLATE_STATUSES)

export function isDocumentTemplateStatus(
  value: unknown
): value is DocumentTemplateStatus {
  return (
    typeof value === 'string' &&
    (DOCUMENT_TEMPLATE_STATUSES as readonly string[]).includes(value)
  )
}

export const DOCUMENT_TEMPLATE_LAYOUT_KEYS = [
  'standard',
  'european',
  'mirrored',
  'total-first',
  'spreadsheet',
  'ledger-plus',
  'ledger-lite',
  'ledger-compact',
  'strip',
  'panel',
  'dense',
  'showcase',
  'elegant',
  'band',
  'sidebar',
  'retail',
] as const

export type DocumentTemplateLayoutKey =
  (typeof DOCUMENT_TEMPLATE_LAYOUT_KEYS)[number]

export const documentTemplateLayoutKeySchema = z.enum(
  DOCUMENT_TEMPLATE_LAYOUT_KEYS
)

const HEX_COLOR = /^#[0-9a-f]{6}$/

/** Lowercase `#rrggbb`. Shorthand and named colors are rejected so stored values compare byte-for-byte. */
export const hexColorSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(HEX_COLOR, 'Use a six-digit hex color such as #1f6feb.')

/**
 * Opaque 876 Storage file id (`file_…`). A template references uploaded
 * images by id only; a rendered URL is resolved by the host at read time.
 */
export const templateFileIdSchema = z
  .string()
  .regex(/^file_[A-Za-z0-9]+$/, 'Must be an 876 Storage file id.')

const labelSchema = z.string().trim().max(60)

/**
 * Free text with `%placeholder%` tokens. Plain text only: templates never
 * accept HTML or CSS, because the rendered document is shown inside the app
 * and to the organization's customers.
 */
const contentSchema = z.string().max(2000)

// Template font sizes are points, matching document design and print units.
const fontSizeSchema = z.number().int().min(6).max(36)

export const DOCUMENT_TEMPLATE_FONTS = [
  'inter',
  'roboto',
  'open-sans',
  'lato',
  'noto-sans',
  'merriweather',
  'source-serif',
  'ubuntu-mono',
] as const

export const PAPER_SIZES = [
  'a4',
  'a5',
  'letter',
  'receipt-58mm',
  'receipt-80mm',
  'receipt-104mm',
] as const
export const ORIENTATIONS = ['portrait', 'landscape'] as const
export const IMAGE_POSITIONS = [
  'center',
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right',
  'tile',
  'stretch',
  'fit',
] as const

const textStyleSchema = z.strictObject({
  fontSize: fontSizeSchema,
  fontColor: hexColorSchema,
})

const blockStyleSchema = textStyleSchema.extend({
  backgroundColor: hexColorSchema.nullable(),
})

/**
 * 876's own background artwork, drawn in code by the document renderer. Keys are
 * durable; labels may change. An uploaded background image wins over a pattern.
 */
export const DOCUMENT_BACKGROUND_PATTERNS = [
  'none',
  'dots',
  'grid',
  'diagonal',
  'waves',
  'mesh',
  'confetti',
  'arcs',
  'contours',
] as const

export type DocumentBackgroundPattern =
  (typeof DOCUMENT_BACKGROUND_PATTERNS)[number]

export const DOCUMENT_BACKGROUND_PATTERN_LABELS: Record<
  DocumentBackgroundPattern,
  string
> = {
  none: 'None',
  dots: 'Dots',
  grid: 'Grid',
  diagonal: 'Diagonal',
  waves: 'Waves',
  mesh: 'Lattice',
  confetti: 'Confetti',
  arcs: 'Arcs',
  contours: 'Contours',
}

export const BACKGROUND_PATTERN_OPACITY = { min: 0.04, max: 0.4 } as const

const backgroundPatternSchema = z
  .enum(DOCUMENT_BACKGROUND_PATTERNS)
  .default('none')

const backgroundPatternOpacitySchema = z
  .number()
  .min(BACKGROUND_PATTERN_OPACITY.min)
  .max(BACKGROUND_PATTERN_OPACITY.max)
  .default(0.12)

export const generalSectionSchema = z.strictObject({
  filenamePattern: z.string().max(120),
  locale: z
    .string()
    .min(2)
    .max(35)
    .refine((value) => {
      try {
        return Intl.getCanonicalLocales(value).length === 1
      } catch {
        return false
      }
    }, 'Use a BCP-47 locale.')
    .default('en-JM'),
  paperSize: z.enum(PAPER_SIZES),
  orientation: z.enum(ORIENTATIONS),
  /** Inches. Layout geometry, never money, so numbers are safe here. */
  margins: z.strictObject({
    top: z.number().min(0).max(2),
    bottom: z.number().min(0).max(2),
    left: z.number().min(0).max(2),
    right: z.number().min(0).max(2),
  }),
  fontFamily: z.enum(DOCUMENT_TEMPLATE_FONTS),
  fontSize: fontSizeSchema,
  fontColor: hexColorSchema,
  labelColor: hexColorSchema,
  backgroundColor: hexColorSchema,
  backgroundImageFileId: templateFileIdSchema.nullable(),
  backgroundImagePosition: z.enum(IMAGE_POSITIONS),
  backgroundPattern: backgroundPatternSchema,
  backgroundPatternOpacity: backgroundPatternOpacitySchema,
  /** `null` follows the organization's brand accent color. */
  accentColor: hexColorSchema.nullable(),
  /** Invoice only: a detachable remittance section at the foot of the page. */
  includePaymentStub: z.boolean(),
})

export const headerSectionSchema = blockStyleSchema.extend({
  show: z.boolean(),
  backgroundImageFileId: templateFileIdSchema.nullable(),
  backgroundPattern: backgroundPatternSchema,
  backgroundPatternOpacity: backgroundPatternOpacitySchema,
  content: contentSchema,
  firstPageOnly: z.boolean(),
  /**
   * Later-pages header, shown via the Chromium margin header when
   * `firstPageOnly` is on. The margin header cannot know the page index,
   * so it also prints on the first page; the editor labels it accordingly.
   */
  otherPagesContent: contentSchema.default(''),
})

export const PAGE_NUMBER_POSITIONS = ['left', 'center', 'right'] as const

export type PageNumberPosition = (typeof PAGE_NUMBER_POSITIONS)[number]

/**
 * Page-number line formats. Tokens are `{page}`, `{pages}` and `{number}`
 * (the document number). Unknown `{tokens}` are left untouched so a typo
 * stays visible in the preview.
 */
export const PAGE_NUMBER_FORMAT_PRESETS = [
  '{page}',
  'Page {page} of {pages}',
  '{number} · {page}/{pages}',
] as const

export const pageNumberSectionSchema = z.strictObject({
  show: z.boolean(),
  position: z.enum(PAGE_NUMBER_POSITIONS),
  format: z.string().max(120),
})

export type PageNumberSettings = z.infer<typeof pageNumberSectionSchema>

export const footerSectionSchema = blockStyleSchema.extend({
  show: z.boolean(),
  backgroundImageFileId: templateFileIdSchema.nullable(),
  backgroundPattern: backgroundPatternSchema,
  backgroundPatternOpacity: backgroundPatternOpacitySchema,
  content: contentSchema,
  /**
   * Legacy visibility flag. `pageNumber.show` is canonical; the resolver
   * derives it from this field when a stored template predates `pageNumber`.
   */
  showPageNumber: z.boolean(),
  pageNumber: pageNumberSectionSchema.default({
    show: true,
    position: 'center',
    format: 'Page {page} of {pages}',
  }),
})

export const organizationSectionSchema = z.strictObject({
  showLogo: z.boolean(),
  /** Rendered logo height in pixels. */
  logoHeight: z.number().int().min(24).max(240),
  showName: z.boolean(),
  name: textStyleSchema,
  showAddress: z.boolean(),
  addressFormat: contentSchema,
})

export const customerSectionSchema = z.strictObject({
  name: textStyleSchema,
  showBillTo: z.boolean(),
  billToLabel: labelSchema,
  billingAddressFormat: contentSchema,
  showShipTo: z.boolean(),
  shipToLabel: labelSchema,
  shippingAddressFormat: contentSchema,
})

export const DOCUMENT_DETAIL_FIELD_KEYS = [
  'number',
  'date',
  'due-date',
  'expiry-date',
  'terms',
  'reference',
  'salesperson',
  'subject',
  'payment-mode',
  'project',
  'statement-period',
  'as-of-date',
] as const

export type DocumentDetailFieldKey = (typeof DOCUMENT_DETAIL_FIELD_KEYS)[number]

const toggleableFieldSchema = <TKey extends string>(
  keys: readonly [TKey, ...TKey[]]
) =>
  z.strictObject({
    key: z.enum(keys),
    show: z.boolean(),
    label: labelSchema,
  })

export const documentDetailsSectionSchema = z.strictObject({
  showTitle: z.boolean(),
  title: labelSchema,
  titleStyle: textStyleSchema,
  fields: z.array(toggleableFieldSchema(DOCUMENT_DETAIL_FIELD_KEYS)).max(20),
  /** Balance-due amount under the title. On by default to match past output. */
  showBalanceDue: z.boolean().default(true),
  /** Organization phone line under the title. Fax has no seller source, so only phone ships. */
  showPhone: z.boolean().default(false),
  contactLabels: z
    .strictObject({ phone: labelSchema.default('Phone') })
    .default({ phone: 'Phone' }),
  /** Rotated status stamp (Paid / Overdue / Void / Draft / Partially paid) in the page corner. */
  statusStamp: z.strictObject({ show: z.boolean() }).default({ show: false }),
  /** Small copy label (Original / Duplicate) near the title. */
  copyLabel: z
    .strictObject({
      show: z.boolean(),
      text: labelSchema.default('Original'),
      fontSize: fontSizeSchema.default(8),
    })
    .default({ show: false, text: 'Original', fontSize: 8 }),
  /** Free text with `%placeholder%` tokens, rendered above the items table when non-empty. */
  attention: contentSchema.default(''),
  /** Document-level custom fields in the detail block. On by default to match past PDF output. */
  showCustomFields: z.boolean().default(true),
})

export const TABLE_COLUMN_KEYS = [
  'line-number',
  'item',
  'quantity',
  'unit',
  'rate',
  'discount',
  'tax',
  'tax-percent',
  'amount',
] as const

export type TableColumnKey = (typeof TABLE_COLUMN_KEYS)[number]

export const STATEMENT_COLUMN_KEYS = [
  'date',
  'type',
  'number',
  'details',
  'amount',
  'payment',
  'balance',
] as const

export const tableSectionSchema = z.strictObject({
  columns: z
    .array(
      toggleableFieldSchema(TABLE_COLUMN_KEYS).extend({
        /** Share of the table width; `null` lets the layout size the column. */
        widthPercent: z.number().int().min(4).max(80).nullable(),
      })
    )
    .max(20),
  statementColumns: z
    .array(
      toggleableFieldSchema(STATEMENT_COLUMN_KEYS).extend({
        widthPercent: z.number().int().min(4).max(80).nullable(),
      })
    )
    .max(7)
    .default([]),
  showItemDescription: z.boolean(),
  showBorders: z.boolean(),
  /** Border colour, applied only while `showBorders` is on. */
  borderColor: hexColorSchema.default('#e5e5e5'),
  /** Print the unit under the quantity instead of its own column. */
  quantityShowsUnit: z.boolean().default(false),
  /** Line amounts include tax (computed from the line tax amount). */
  amountIncludesTax: z.boolean().default(false),
  /** Item cell format with `%item.name%`, `%item.sku%`, `%item.description%` tokens. */
  itemFormat: contentSchema.default('%item.name%'),
  /** Column labels used when lines originate from time billing. */
  timeLabels: z
    .strictObject({
      item: labelSchema.default('Task'),
      description: labelSchema.default('Description'),
      hours: labelSchema.default('Hours'),
      days: labelSchema.default('Days'),
    })
    .default({
      item: 'Task',
      description: 'Description',
      hours: 'Hours',
      days: 'Days',
    }),
  /** Item custom-field columns. On by default to match past PDF output. */
  showCustomFieldColumns: z.boolean().default(true),
  /** Share of the table width for each custom-field column; `null` lets the layout size it. */
  customFieldColumnWidth: z
    .number()
    .int()
    .min(4)
    .max(80)
    .nullable()
    .default(null),
  header: blockStyleSchema,
  row: blockStyleSchema,
  description: textStyleSchema,
})

export const CURRENCY_SYMBOL_POSITIONS = ['before', 'after', 'none'] as const

export type CurrencySymbolPosition = (typeof CURRENCY_SYMBOL_POSITIONS)[number]

export const totalsSectionSchema = z.strictObject({
  show: z.boolean(),
  showPaymentDetails: z.boolean(),
  showAmountInWords: z.boolean(),
  /**
   * Legacy currency visibility flag. `currencySymbol` is canonical; the
   * resolver derives it from this field when a stored template predates
   * `currencySymbol`.
   */
  showCurrencySymbol: z.boolean(),
  /** Where the currency symbol prints relative to the amount. */
  currencySymbol: z.enum(CURRENCY_SYMBOL_POSITIONS).default('before'),
  showQuantityTotal: z.boolean(),
  showTaxSummary: z.boolean(),
  /** Subtotal after discounts and charges, before tax. Shown only with tax. */
  showTaxableAmount: z.boolean().default(false),
  subtotalLabel: labelSchema,
  discountLabel: labelSchema.default('Discount'),
  shippingLabel: labelSchema.default('Shipping'),
  adjustmentLabel: labelSchema.default('Adjustment'),
  taxLabel: labelSchema.default('Tax'),
  taxableAmountLabel: labelSchema.default('Taxable amount'),
  quantityLabel: labelSchema.default('Quantity'),
  creditsAppliedLabel: labelSchema.default('Credits applied'),
  paymentsReceivedLabel: labelSchema.default('Payments received'),
  refundsLabel: labelSchema.default('Refunds'),
  writeOffLabel: labelSchema.default('Written off'),
  retentionLabel: labelSchema.default('Retention'),
  totalLabel: labelSchema,
  balanceDueLabel: labelSchema,
  totalStyle: blockStyleSchema,
  balanceDueStyle: blockStyleSchema,
})

const labelledBlockSchema = z.strictObject({
  show: z.boolean(),
  label: labelSchema,
  fontSize: fontSizeSchema,
})

export const otherDetailsSectionSchema = z.strictObject({
  notes: labelledBlockSchema,
  terms: labelledBlockSchema,
  showPaymentOptions: z.boolean(),
  paymentOptionsLabel: labelSchema.default('Payment options'),
  showBankDetails: z.boolean(),
  bankDetailsLabel: labelSchema.default('Bank details'),
  showQrCode: z.boolean(),
  qrCodeLabel: labelSchema.default('Payment QR code'),
  signature: z.strictObject({
    show: z.boolean(),
    label: labelSchema,
    imageFileId: templateFileIdSchema.nullable(),
  }),
  additionalSignature: z
    .strictObject({
      show: z.boolean(),
      label: labelSchema,
      imageFileId: templateFileIdSchema.nullable(),
    })
    .default({ show: false, label: 'Authorised by', imageFileId: null }),
  showPaymentLink: z.boolean().default(false),
  paymentLinkLabel: labelSchema.default('Pay online'),
  /**
   * Written annexure (clauses, by-laws) with `%placeholder%` tokens,
   * rendered on its own final page before uploaded annexure files.
   */
  annexureContent: contentSchema.default(''),
  annexures: z
    .array(z.strictObject({ fileId: templateFileIdSchema, title: labelSchema }))
    .max(3)
    .default([]),
})

export const documentLabelsSectionSchema = z.strictObject({
  page: labelSchema,
  of: labelSchema,
  paymentStubDocument: labelSchema,
  paymentStubDueDate: labelSchema,
  paymentStubAmountDue: labelSchema,
  paymentStubAmountEnclosed: labelSchema,
  statementOpeningBalance: labelSchema,
  statementClosingBalance: labelSchema,
})

/**
 * Effective footer page-number visibility. The legacy `showPageNumber` flag
 * and the newer `pageNumber.show` must both be on: stored templates that
 * predate `pageNumber` parse with its default (`show: true`), so the legacy
 * flag alone still decides for them, while new editors write both together.
 */
export function footerPageNumberVisible(footer: {
  showPageNumber: boolean
  pageNumber?: { show: boolean }
}): boolean {
  return footer.showPageNumber && (footer.pageNumber?.show ?? true)
}

/**
 * Effective currency symbol position. Stored templates that predate
 * `currencySymbol` parse with its default (`'before'`), so the legacy
 * `showCurrencySymbol` flag alone still decides for them, while new editors
 * write both together.
 */
export function totalsCurrencyPosition(totals: {
  showCurrencySymbol: boolean
  currencySymbol?: CurrencySymbolPosition
}): CurrencySymbolPosition {
  const position = totals.currencySymbol ?? 'before'
  if (!totals.showCurrencySymbol && position === 'before') return 'none'
  return position
}

/** The fully resolved template a renderer consumes. Every field is present. */
export const documentTemplateSettingsSchema = z.strictObject({
  general: generalSectionSchema,
  header: headerSectionSchema,
  footer: footerSectionSchema,
  organization: organizationSectionSchema,
  customer: customerSectionSchema,
  documentDetails: documentDetailsSectionSchema,
  table: tableSectionSchema,
  totals: totalsSectionSchema,
  otherDetails: otherDetailsSectionSchema,
  labels: documentLabelsSectionSchema.default({
    page: 'Page',
    of: 'of',
    paymentStubDocument: 'Invoice',
    paymentStubDueDate: 'Due date',
    paymentStubAmountDue: 'Amount due',
    paymentStubAmountEnclosed: 'Amount enclosed',
    statementOpeningBalance: 'Opening Balance',
    statementClosingBalance: 'Closing Balance',
  }),
})

export type DocumentTemplateSettings = z.infer<
  typeof documentTemplateSettingsSchema
>

export const DOCUMENT_TEMPLATE_SECTION_KEYS = Object.keys(
  documentTemplateSettingsSchema.shape
) as (keyof DocumentTemplateSettings)[]

/**
 * What is persisted: only sections/fields that differ from the layout default.
 * Each section is a partial of its resolved shape; arrays are replaced
 * wholesale per section and merged by `key` at resolution.
 */
export const documentTemplateOverridesSchema = z.strictObject({
  general: generalSectionSchema
    .partial()
    .safeExtend({
      locale: generalSectionSchema.shape.locale.unwrap().optional(),
      backgroundPattern: generalSectionSchema.shape.backgroundPattern
        .unwrap()
        .optional(),
      backgroundPatternOpacity:
        generalSectionSchema.shape.backgroundPatternOpacity.unwrap().optional(),
    })
    .optional(),
  header: headerSectionSchema
    .partial()
    .safeExtend({
      otherPagesContent: headerSectionSchema.shape.otherPagesContent
        .unwrap()
        .optional(),
      backgroundPattern: headerSectionSchema.shape.backgroundPattern
        .unwrap()
        .optional(),
      backgroundPatternOpacity:
        headerSectionSchema.shape.backgroundPatternOpacity.unwrap().optional(),
    })
    .optional(),
  footer: footerSectionSchema
    .partial()
    .safeExtend({
      pageNumber: footerSectionSchema.shape.pageNumber.unwrap().optional(),
      backgroundPattern: footerSectionSchema.shape.backgroundPattern
        .unwrap()
        .optional(),
      backgroundPatternOpacity:
        footerSectionSchema.shape.backgroundPatternOpacity.unwrap().optional(),
    })
    .optional(),
  organization: organizationSectionSchema.partial().optional(),
  customer: customerSectionSchema.partial().optional(),
  documentDetails: documentDetailsSectionSchema
    .partial()
    .safeExtend({
      showBalanceDue: documentDetailsSectionSchema.shape.showBalanceDue
        .unwrap()
        .optional(),
      showPhone: documentDetailsSectionSchema.shape.showPhone
        .unwrap()
        .optional(),
      contactLabels: documentDetailsSectionSchema.shape.contactLabels
        .unwrap()
        .optional(),
      statusStamp: documentDetailsSectionSchema.shape.statusStamp
        .unwrap()
        .optional(),
      copyLabel: documentDetailsSectionSchema.shape.copyLabel
        .unwrap()
        .optional(),
      attention: documentDetailsSectionSchema.shape.attention
        .unwrap()
        .optional(),
      showCustomFields: documentDetailsSectionSchema.shape.showCustomFields
        .unwrap()
        .optional(),
    })
    .optional(),
  table: tableSectionSchema
    .partial()
    .safeExtend({
      statementColumns: tableSectionSchema.shape.statementColumns
        .unwrap()
        .optional(),
      borderColor: tableSectionSchema.shape.borderColor.unwrap().optional(),
      quantityShowsUnit: tableSectionSchema.shape.quantityShowsUnit
        .unwrap()
        .optional(),
      amountIncludesTax: tableSectionSchema.shape.amountIncludesTax
        .unwrap()
        .optional(),
      itemFormat: tableSectionSchema.shape.itemFormat.unwrap().optional(),
      timeLabels: tableSectionSchema.shape.timeLabels.unwrap().optional(),
      showCustomFieldColumns: tableSectionSchema.shape.showCustomFieldColumns
        .unwrap()
        .optional(),
      customFieldColumnWidth: tableSectionSchema.shape.customFieldColumnWidth
        .unwrap()
        .optional(),
    })
    .optional(),
  totals: totalsSectionSchema
    .partial()
    .safeExtend({
      currencySymbol: totalsSectionSchema.shape.currencySymbol
        .unwrap()
        .optional(),
      showTaxableAmount: totalsSectionSchema.shape.showTaxableAmount
        .unwrap()
        .optional(),
      discountLabel: labelSchema.optional(),
      shippingLabel: labelSchema.optional(),
      adjustmentLabel: labelSchema.optional(),
      taxLabel: labelSchema.optional(),
      taxableAmountLabel: labelSchema.optional(),
      quantityLabel: labelSchema.optional(),
      creditsAppliedLabel: labelSchema.optional(),
      paymentsReceivedLabel: labelSchema.optional(),
      refundsLabel: labelSchema.optional(),
      writeOffLabel: labelSchema.optional(),
      retentionLabel: labelSchema.optional(),
    })
    .optional(),
  otherDetails: otherDetailsSectionSchema
    .partial()
    .safeExtend({
      paymentOptionsLabel: labelSchema.optional(),
      bankDetailsLabel: labelSchema.optional(),
      qrCodeLabel: labelSchema.optional(),
      showPaymentLink: otherDetailsSectionSchema.shape.showPaymentLink
        .unwrap()
        .optional(),
      paymentLinkLabel: labelSchema.optional(),
      annexureContent: otherDetailsSectionSchema.shape.annexureContent
        .unwrap()
        .optional(),
      annexures: otherDetailsSectionSchema.shape.annexures.unwrap().optional(),
    })
    .optional(),
  labels: documentLabelsSectionSchema.partial().optional(),
})

export type DocumentTemplateOverrides = z.infer<
  typeof documentTemplateOverridesSchema
>

export const DOCUMENT_TEMPLATE_SCHEMA_VERSION = 1
