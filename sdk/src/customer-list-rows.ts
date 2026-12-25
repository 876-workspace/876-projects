import { z } from 'zod'

import { agreementSchema } from './resources/customers/agreements.js'
import {
  approvalSubjectTypeSchema,
  approvalDecisionSchema,
  approvalKindSchema,
  approvalMethodSchema,
  clientRequestClassificationSchema,
  clientRequestDispositionSchema,
  customerProjectSummarySchema,
  customerSummarySchema,
  engagementStatusSchema,
  engagementTypeSchema,
  renewalReminderDraftSchema,
} from './resources/customers/customers-schemas.js'
import { documentEntrySchema } from './resources/customers/document-register.js'

/*
 * The rows of the customer lists. Customer names come from billing; a name is
 * null while billing can't be reached.
 */

const name = z.string().nullable()
const engagement = z
  .object({ id: z.string(), key: z.string(), name: z.string() })
  .nullable()

export const customerListRowSchema = customerSummarySchema
export type CustomerListRow = z.infer<typeof customerListRowSchema>

export const engagementListRowSchema = z.object({
  id: z.string(),
  key: z.string(),
  name: z.string(),
  type: engagementTypeSchema,
  status: engagementStatusSchema,
  billingCustomerId: z.string(),
  customerName: name,
  ownerUserId: z.string(),
  /** Its projects the caller may open. */
  projects: z.array(customerProjectSummarySchema),
  startsAt: z.number().nullable(),
  targetEndAt: z.number().nullable(),
  warrantyEndsAt: z.number().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type EngagementListRow = z.infer<typeof engagementListRowSchema>

export const clientRequestListRowSchema = z.object({
  id: z.string(),
  number: z.number(),
  subject: name,
  /** The request came from the CRM, which holds its subject. */
  fromCrm: z.boolean(),
  classification: clientRequestClassificationSchema,
  disposition: clientRequestDispositionSchema,
  billingCustomerId: z.string(),
  customerName: name,
  engagement,
  project: customerProjectSummarySchema.nullable(),
  suggestion: clientRequestDispositionSchema.nullable(),
  decidedByUserId: name,
  decidedAt: z.number().nullable(),
  createdAt: z.number(),
})
export type ClientRequestListRow = z.infer<typeof clientRequestListRowSchema>

export const approvalListRowSchema = z.object({
  id: z.string(),
  subjectType: approvalSubjectTypeSchema,
  subjectId: z.string(),
  /** What the approval is about; null when that record is gone. */
  subjectName: name,
  subjectHash: z.string(),
  engagement,
  kind: approvalKindSchema,
  decision: approvalDecisionSchema,
  exceptions: name,
  method: approvalMethodSchema.nullable(),
  requestedByUserId: z.string(),
  requestedAt: z.number(),
  decidedAt: z.number().nullable(),
})
export type ApprovalListRow = z.infer<typeof approvalListRowSchema>

export const agreementListRowSchema = agreementSchema.extend({
  customerName: name,
  engagement,
})
export type AgreementListRow = z.infer<typeof agreementListRowSchema>

export const customerDocumentListRowSchema = documentEntrySchema.extend({
  /** The record the document belongs to; null when it is gone. */
  subjectName: name,
})
export type CustomerDocumentListRow = z.infer<
  typeof customerDocumentListRowSchema
>

export const renewalListRowSchema = renewalReminderDraftSchema
export type RenewalListRow = z.infer<typeof renewalListRowSchema>
