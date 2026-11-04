import type { BillingOperations } from '@876/projects/host-contracts/billing'
import type { InvoicesOperations } from '@876/projects/host-contracts/invoices'
import type { z } from 'zod'
import type { invoicesCreateArgsSchema } from '@876/projects/host-contracts/invoices'
/** Only invoice drafting and the finance projection used by Projects. */
export interface BillingProvider {
  createClient(): InvoicesOperations
  createSessionClient(
    organizationId: string,
    accessToken?: string,
    requestId?: string
  ): BillingOperations
}
export type BillingInvoiceCreateParams = z.output<
  typeof invoicesCreateArgsSchema
>[1]
