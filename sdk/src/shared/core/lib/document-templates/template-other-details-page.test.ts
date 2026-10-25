import { describe, expect, it } from 'vitest'

import { layoutDefaults } from './layouts.js'
import { resolveDocumentTemplate } from './resolve.js'
import {
  IMAGE_POSITIONS,
  PAPER_SIZES,
  documentTemplateOverridesSchema,
  documentTemplateSettingsSchema,
  paperSizeAllowedForDocumentType,
} from './schema.js'

describe('paper A5', () => {
  it('registers A5 in the paper sizes', () => {
    expect(PAPER_SIZES).toContain('a5')
  })

  it('allows A5 for full-page documents', () => {
    expect(paperSizeAllowedForDocumentType('a5', 'invoice')).toBe(true)
    expect(paperSizeAllowedForDocumentType('a5', 'sales-receipt')).toBe(true)
  })

  it('keeps a stored A5 paper size through the resolver', () => {
    const resolved = resolveDocumentTemplate('standard', 'invoice', {
      general: { paperSize: 'a5' },
    })
    expect(resolved.general.paperSize).toBe('a5')
  })

  it('accepts a sparse A5 override', () => {
    const parsed = documentTemplateOverridesSchema.safeParse({
      general: { paperSize: 'a5' },
    })
    expect(parsed.success).toBe(true)
  })
})

describe('background image fit', () => {
  it('registers stretch and fit positions', () => {
    expect(IMAGE_POSITIONS).toContain('stretch')
    expect(IMAGE_POSITIONS).toContain('fit')
  })

  it('accepts a sparse stretch override', () => {
    const parsed = documentTemplateOverridesSchema.safeParse({
      general: { backgroundImagePosition: 'stretch' },
    })
    expect(parsed.success).toBe(true)
  })
})

describe('header other-pages content', () => {
  it('leaves later-pages content empty by default', () => {
    expect(layoutDefaults('standard', 'invoice').header.otherPagesContent).toBe(
      ''
    )
  })

  it('keeps stored later-pages content through the resolver', () => {
    const resolved = resolveDocumentTemplate('standard', 'invoice', {
      header: { firstPageOnly: true, otherPagesContent: 'Continued' },
    })
    expect(resolved.header.otherPagesContent).toBe('Continued')
  })

  it('accepts a sparse later-pages override', () => {
    const parsed = documentTemplateOverridesSchema.safeParse({
      header: { otherPagesContent: 'Continued overleaf' },
    })
    expect(parsed.success).toBe(true)
  })
})

describe('other-details additions', () => {
  it('leaves the annexure page empty by default', () => {
    expect(layoutDefaults('standard', 'invoice').otherDetails.annexureContent).toBe(
      ''
    )
  })

  it('hides the additional signature by default', () => {
    expect(
      layoutDefaults('standard', 'invoice').otherDetails.additionalSignature
    ).toEqual({ show: false, label: 'Authorised by', imageFileId: null })
  })

  it('hides the payment link by default with a Pay online label', () => {
    const other = layoutDefaults('standard', 'invoice').otherDetails
    expect(other.showPaymentLink).toBe(false)
    expect(other.paymentLinkLabel).toBe('Pay online')
  })

  it('fills every new field for templates stored before them', () => {
    const resolved = resolveDocumentTemplate('standard', 'invoice', {
      otherDetails: { showBankDetails: true },
    })
    expect(resolved.otherDetails.annexureContent).toBe('')
    expect(resolved.otherDetails.additionalSignature).toEqual({
      show: false,
      label: 'Authorised by',
      imageFileId: null,
    })
    expect(resolved.otherDetails.showPaymentLink).toBe(false)
    expect(resolved.otherDetails.paymentLinkLabel).toBe('Pay online')
    expect(resolved.header.otherPagesContent).toBe('')
  })

  it('keeps stored values for every new field', () => {
    const resolved = resolveDocumentTemplate('standard', 'invoice', {
      otherDetails: {
        annexureContent: 'Clause 1\nClause 2',
        additionalSignature: {
          show: true,
          label: 'Authorised by',
          imageFileId: null,
        },
        showPaymentLink: true,
        paymentLinkLabel: 'Pay now',
      },
    })
    expect(resolved.otherDetails.annexureContent).toBe('Clause 1\nClause 2')
    expect(resolved.otherDetails.additionalSignature.show).toBe(true)
    expect(resolved.otherDetails.showPaymentLink).toBe(true)
    expect(resolved.otherDetails.paymentLinkLabel).toBe('Pay now')
  })

  it('accepts sparse overrides for the new other-details fields', () => {
    const parsed = documentTemplateOverridesSchema.safeParse({
      otherDetails: {
        annexureContent: 'By-laws apply.',
        showPaymentLink: true,
        paymentLinkLabel: 'Pay now',
      },
    })
    expect(parsed.success).toBe(true)
  })

  it('parses fully resolved settings with every new field present', () => {
    const parsed = documentTemplateSettingsSchema.safeParse(
      layoutDefaults('elegant', 'quote')
    )
    expect(parsed.success).toBe(true)
  })
})
