import { describe, expect, it } from 'vitest'
import { resolveDocumentTemplate } from './resolve.js'

describe('other-details additions', () => {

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
})
