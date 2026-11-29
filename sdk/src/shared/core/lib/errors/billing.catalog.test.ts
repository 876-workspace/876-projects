import { describe, expect, it } from 'vitest'

import { BILLING_ERRORS } from './billing.js'

describe('Billing error catalog', () => {
  it('keeps the expected catalog count', () => {
    expect(Object.keys(BILLING_ERRORS)).toHaveLength(170)
  })

  it('publishes user-safe inventory conflict errors', () => {
    expect({
      'billing/inventory-conflict':
        BILLING_ERRORS['billing/inventory-conflict'],
      'billing/insufficient-stock':
        BILLING_ERRORS['billing/insufficient-stock'],
      'billing/reservation-invalid-state':
        BILLING_ERRORS['billing/reservation-invalid-state'],
      'billing/stock-reservation-not-found':
        BILLING_ERRORS['billing/stock-reservation-not-found'],
      'billing/stock-level-not-found':
        BILLING_ERRORS['billing/stock-level-not-found'],
    }).toEqual({
      'billing/inventory-conflict': {
        message: 'Stock changed. Refresh the stock level and try again.',
        httpStatus: 409,
      },
      'billing/insufficient-stock': {
        message: 'There is not enough stock for this operation.',
        httpStatus: 409,
      },
      'billing/reservation-invalid-state': {
        message:
          'This stock reservation cannot be updated in its current state.',
        httpStatus: 409,
      },
      'billing/stock-reservation-not-found': {
        message: 'The stock reservation was not found.',
        httpStatus: 404,
      },
      'billing/stock-level-not-found': {
        message: 'The stock level was not found.',
        httpStatus: 404,
      },
    })
  })
})
