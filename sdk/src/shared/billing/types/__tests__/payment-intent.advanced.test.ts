import { describe, expect, it } from 'vitest'
import { PaymentIntentSchema } from '../payment-intent.schema.js'

function aPaymentIntent(overrides: Record<string, unknown> = {}) {
  return {
    object: 'payment_intent' as const,
    id: 'pi_abc123',
    tenantId: 'ten_001',
    customerId: 'cus_9f2a1b',
    invoiceId: 'inv_001',
    subscriptionId: 'sub_001',
    amount: '2500',
    amountCapturable: '0',
    amountReceived: '0',
    currency: 'USD',
    status: 'REQUIRES_PAYMENT_METHOD' as const,
    captureMethod: 'AUTOMATIC' as const,
    confirmationMethod: 'AUTOMATIC' as const,
    paymentMethodId: 'pm_1',
    mandateId: null,
    paymentMethodTypes: ['card'],
    setupFutureUsage: 'off_session',
    description: 'Invoice payment',
    receiptEmail: 'billing@acme.test',
    statementDescriptor: 'ACME',
    statementDescriptorSuffix: null,
    lastPaymentError: null,
    nextAction: null,
    processing: null,
    attemptCount: 0,
    latestPaymentId: null,
    latestAttemptId: null,
    canceledAt: null,
    cancellationReason: null,
    provider: 'stripe',
    providerConnectionId: 'conn_1',
    providerIntentId: 'pi_stripe_1',
    idempotencyKey: 'idem_1',
    metadata: null,
    createdAt: 1_720_000_000,
    updatedAt: 1_720_000_000,
    ...overrides,
  }
}

describe('PaymentIntentSchema / unit / core validation', () => {

  it('rejects invalid status (strict enum)', () => {
    const result = PaymentIntentSchema.safeParse(
      aPaymentIntent({ status: 'UNKNOWN' } as any)
    )
    expect(result.success).toBe(false)
  })

  it('rejects currency not exactly 3 chars', () => {
    expect(
      PaymentIntentSchema.safeParse(aPaymentIntent({ currency: 'US' } as any))
        .success
    ).toBe(false)
    expect(
      PaymentIntentSchema.safeParse(aPaymentIntent({ currency: 'USDT' } as any))
        .success
    ).toBe(false)
  })

  it('rejects extra top-level credential field (strict)', () => {
    const input = { ...aPaymentIntent(), credential: 'leak' } as any
    expect(PaymentIntentSchema.safeParse(input).success).toBe(false)
  })

  it('requires amount as string (minor amount serialized)', () => {
    expect(
      PaymentIntentSchema.safeParse(aPaymentIntent({ amount: 2500 } as any))
        .success
    ).toBe(false)
    expect(
      PaymentIntentSchema.safeParse(aPaymentIntent({ amount: '2500' } as any))
        .success
    ).toBe(true)
  })

  it('validates captureMethod enum', () => {
    expect(
      PaymentIntentSchema.safeParse(
        aPaymentIntent({ captureMethod: 'MANUAL' } as any)
      ).success
    ).toBe(true)
    expect(
      PaymentIntentSchema.safeParse(
        aPaymentIntent({ captureMethod: 'INVALID' } as any)
      ).success
    ).toBe(false)
  })
})
