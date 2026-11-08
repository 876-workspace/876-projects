import type { z } from 'zod'
import type { invoicesCreateArgsSchema } from '@876/projects/host-contracts/invoices'
export type BillingInvoiceCreateParams = z.output<
  typeof invoicesCreateArgsSchema
>[1]
