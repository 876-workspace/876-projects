import { generateId as generateCoreId } from '@876/projects/shared/core/lib/id/index'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import type { BillingProvider } from '@876/projects/providers'
import { generateId } from '../../platform/ids.js'
import { localSuccess, localFailure } from '../local-result.js'
import { localInvoiceRepository as repository } from './local.repository.js'

// Local billing keeps draft invoices only. Explicit minor-unit amounts avoid
// inventing a catalog, tax engine, exchange rates or payment processing.
const amount = z
  .union([
    z.string().regex(/^\d+$/),
    z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  ])
  .transform(String)
const inputSchema = z.object({
  customerId: z.string().min(1),
  currency: z.string().length(3).default('USD'),
  lines: z.array(
    z.object({
      description: z.string().nullish(),
      quantity: z
        .number()
        .int()
        .positive()
        .max(Number.MAX_SAFE_INTEGER)
        .default(1),
      unitAmount: amount,
      taxAmount: amount.default('0'),
      discountAmount: amount.default('0'),
    })
  ),
  discountAmount: amount.default('0'),
  shippingAmount: amount.default('0'),
  adjustmentAmount: amount.default('0'),
  issueAt: z.number().int().nullish(),
  dueAt: z.number().int().nullish(),
  notes: z.string().nullish(),
  terms: z.string().nullish(),
  subject: z.string().nullish(),
  orderNumber: z.string().nullish(),
  referenceNumber: z.string().nullish(),
  sourceExternalReference: z.string().nullish(),
  subscriptionId: z.string().nullish(),
  taxBehavior: z.literal('EXCLUSIVE').default('EXCLUSIVE'),
})

const invoiceFetch: typeof fetch = async (url, init) => {
  const parts = new URL(String(url)).pathname.split('/').map(decodeURIComponent)
  const organizationId = parts[5] ?? '',
    id = parts[7]
  const fail = (code: string, status = 400) =>
    Response.json(localFailure(code), { status })
  if (!organizationId || parts[6] !== 'invoices')
    return fail('billing/invalid-request')
  if (init?.method === 'GET' && id) {
    const row = await repository.get(organizationId, id)
    return row
      ? Response.json(localSuccess(row.data))
      : fail('billing/invoice-not-found', 404)
  }
  const parsed = inputSchema.safeParse(JSON.parse(String(init?.body ?? '{}')))
  if (init?.method !== 'POST' || !parsed.success)
    return fail('billing/invalid-request')
  const input = parsed.data
  const key = new Headers(init.headers).get('Idempotency-Key')
  if (!key) return fail('billing/invalid-request')
  const timestamp = Math.floor(Date.now() / 1000)
  const invoiceId = generateCoreId('invoice')
  const lines = input.lines.map((line, position) => ({
    object: 'invoice_line',
    id: generateId('localInvoiceLine'),
    itemId: null,
    priceId: null,
    description: line.description ?? '',
    unit: null,
    position,
    quantity: line.quantity,
    unitAmount: line.unitAmount,
    taxAmount: line.taxAmount,
    discountAmount: line.discountAmount,
    totalAmount: (
      BigInt(line.unitAmount) * BigInt(line.quantity) +
      BigInt(line.taxAmount) -
      BigInt(line.discountAmount)
    ).toString(),
    createdAt: timestamp,
    updatedAt: timestamp,
  }))
  const subtotal = input.lines.reduce(
    (sum, line) => sum + BigInt(line.unitAmount) * BigInt(line.quantity),
    0n
  )
  const tax = input.lines.reduce(
    (sum, line) => sum + BigInt(line.taxAmount),
    0n
  )
  const discount =
    BigInt(input.discountAmount) +
    input.lines.reduce((sum, line) => sum + BigInt(line.discountAmount), 0n)
  const total =
    subtotal +
    tax -
    discount +
    BigInt(input.shippingAmount) +
    BigInt(input.adjustmentAmount)
  if (total < 0n || lines.some((line) => BigInt(line.totalAmount) < 0n))
    return fail('billing/invalid-request')
  const data = {
    object: 'invoice',
    id: invoiceId,
    source: {
      appId: '876-projects',
      externalReference: input.sourceExternalReference ?? null,
    },
    customerId: input.customerId,
    quoteId: null,
    subscriptionId: input.subscriptionId ?? null,
    number: invoiceId,
    status: 'DRAFT',
    billingReason: 'manual',
    currency: input.currency,
    orderNumber: input.orderNumber ?? null,
    referenceNumber: input.referenceNumber ?? null,
    subject: input.subject ?? null,
    taxBehavior: input.taxBehavior,
    issueAt: input.issueAt ?? null,
    dueAt: input.dueAt ?? null,
    sentAt: null,
    paidAt: null,
    voidedAt: null,
    subtotalAmount: String(subtotal),
    taxAmount: String(tax),
    discountAmount: String(discount),
    shippingAmount: input.shippingAmount,
    adjustmentAmount: input.adjustmentAmount,
    totalAmount: String(total),
    amountDue: String(total),
    amountPaid: '0',
    amountCredited: '0',
    amountWrittenOff: '0',
    notes: input.notes ?? null,
    terms: input.terms ?? null,
    metadata: null,
    createdAt: timestamp,
    updatedAt: timestamp,
    lines,
  }
  const hash = createHash('sha256').update(JSON.stringify(input)).digest('hex')
  const row = await repository.create(
    organizationId,
    key,
    hash,
    invoiceId,
    data
  )
  return row.requestHash === hash
    ? Response.json(localSuccess(row.data))
    : fail('billing/idempotency-conflict', 409)
}

export const billingLocal: BillingProvider = {
  createSessionClient: () => ({
    projects: {
      list: async () =>
        localFailure(
          'billing/local-unavailable',
          'Financial project projections are not available in local mode.'
        ),
      profitability: async () =>
        localFailure(
          'billing/local-unavailable',
          'Profitability calculations are not available in local mode.'
        ),
    },
  }),
  createClient: () => {
    const call = async (path: string, init: RequestInit) =>
      (await (
        await invoiceFetch(`http://projects.local${path}`, init)
      ).json()) as never
    const base = (organizationId: string) =>
      `/api/v1/integrations/organizations/${encodeURIComponent(organizationId)}/invoices`
    return {
      invoices: {
        create: (organizationId, params, options) =>
          call(base(organizationId), {
            method: 'POST',
            headers: { 'Idempotency-Key': options.idempotencyKey },
            body: JSON.stringify(params),
          }),
        retrieve: (organizationId, invoiceId) =>
          call(`${base(organizationId)}/${encodeURIComponent(invoiceId)}`, {
            method: 'GET',
          }),
      },
    }
  },
}
