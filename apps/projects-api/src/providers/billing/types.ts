/** Projects billing operations are exposed by the finance service adapter. */
type BillingSdkClient = ReturnType<typeof import('@876/billing/service').create876BillingServiceClient>
export interface BillingProvider {
  createClient(): {
    invoices: Pick<BillingSdkClient['invoices'], 'create' | 'retrieve'>
  }
}
export type { BillingInvoiceCreateParams } from '@876/billing/service'
