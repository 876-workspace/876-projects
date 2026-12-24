import { describe, expect, it } from 'vitest'
import {
  PaymentMethodSchema,
  DeletedPaymentMethodSchema,
  PaymentMethodListSchema,
} from '../payment-method.schema.js'

// Data builder — realistic, centralized factory per guide 1.8-1.9
function aPaymentMethod(overrides: Record<string, unknown> = {}) {
  return {
    object: 'payment_method' as const,
    id: 'pm_2a8f9c1e3b4d4e6f',
    tenantId: 'ten_001',
    customerId: 'cus_9f2a1b',
    type: 'CARD' as const,
    status: 'ACTIVE' as const,
    allowRedisplay: 'ALWAYS' as const,
    reusable: true,
    isDefault: false,
    billingDetails: { name: 'Acme Inc', email: 'billing@acme.test' },
    card: { brand: 'visa', last4: '4242', exp_month: 12, exp_year: 2030 },
    bankAccount: null,
    wallet: null,
    manual: null,
    fingerprint: 'fp_abc123',
    displayLabel: 'Visa •••• 4242',
    expMonth: 12,
    expYear: 2030,
    provider: 'stripe',
    providerPaymentMethodId: 'pm_stripe_1',
    providerConnectionId: 'conn_1',
    detachedAt: null,
    metadata: { createdBy: 'console' },
    createdAt: 1_720_000_000,
    updatedAt: 1_720_000_001,
    ...overrides,
  }
}

function aList(count = 2) {
  return {
    object: 'list' as const,
    data: Array.from({ length: count }, (_, i) =>
      aPaymentMethod({ id: `pm_${i + 1}` })
    ),
    has_more: false,
    url: '/api/v1/organizations/org_1/payment-methods',
    total_count: count,
  }
}

describe('PaymentMethodSchema / unit / schema validation', () => {

  it('rejects when credential leaks into client response (security contract)', () => {
    // Arrange
    const withCredential = aPaymentMethod({
      credential: { sealedValue: 'la1:secret' },
    } as any)
    // Act
    const result = PaymentMethodSchema.safeParse(withCredential as any)
    // Assert
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.path).toBeDefined()
  })

  it.each([['CRYPTO'], ['BANK'], ['CARD_TYPE_FAKE'], ['']])(
    'rejects invalid type %s (black-box — only public schema)',
    (type) => {
      expect(
        PaymentMethodSchema.safeParse(aPaymentMethod({ type } as any)).success
      ).toBe(false)
    }
  )

  it.each([['UNKNOWN'], ['FAKE'], ['active'], ['']])(
    'rejects invalid status %s',
    (status) => {
      expect(
        PaymentMethodSchema.safeParse(aPaymentMethod({ status } as any)).success
      ).toBe(false)
    }
  )

  it('requires non-empty id, tenantId, customerId', () => {
    // Arrange
    const emptyId = aPaymentMethod({ id: '' })
    const emptyTenant = aPaymentMethod({ tenantId: '' })
    const emptyCustomer = aPaymentMethod({ customerId: '' })
    // Act & Assert
    expect(PaymentMethodSchema.safeParse(emptyId).success).toBe(false)
    expect(PaymentMethodSchema.safeParse(emptyTenant).success).toBe(false)
    expect(PaymentMethodSchema.safeParse(emptyCustomer).success).toBe(false)
  })
})

describe('PaymentMethod deleted tombstone / unit / strict', () => {

  it('rejects deleted without id', () => {
    expect(
      DeletedPaymentMethodSchema.safeParse({
        object: 'payment_method',
        deleted: true,
      } as any).success
    ).toBe(false)
  })

  it('rejects deleted with extra fields', () => {
    expect(
      DeletedPaymentMethodSchema.safeParse({
        object: 'payment_method',
        id: 'pm_1',
        deleted: true,
        extra: 1,
      } as any).success
    ).toBe(false)
  })
})

describe('PaymentMethodListSchema / contract / list envelope', () => {

  it('rejects list with credential inside data', () => {
    const input = {
      ...aList(1),
      data: [{ ...aPaymentMethod(), credential: 'leak' } as any],
    }
    expect(PaymentMethodListSchema.safeParse(input as any).success).toBe(false)
  })
})
