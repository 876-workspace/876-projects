import { z } from 'zod'

export const agreementTypes = ['msa', 'sow', 'nda', 'dpa', 'amendment', 'maintenance', 'other'] as const
export const agreementStatuses = ['draft', 'internal_review', 'sent', 'executed', 'superseded', 'expired', 'terminated'] as const

const fields = {
  title: z.string().trim().min(1).max(500),
  effectiveAt: z.number().int().nonnegative().nullable().optional(),
  expiresAt: z.number().int().nonnegative().nullable().optional(),
  draftDocId: z.string().trim().min(1).nullable().optional(),
}

export const createAgreementSchema = z.object({
  billingCustomerId: z.string().trim().min(1),
  engagementId: z.string().trim().min(1).nullable().optional(),
  parentAgreementId: z.string().trim().min(1).nullable().optional(),
  type: z.enum(agreementTypes),
  ...fields,
}).strict()
export const updateAgreementSchema = z.object(fields).partial().strict()
export const transitionAgreementSchema = z.object({
  status: z.enum(agreementStatuses),
}).strict()
export const agreementUploadSchema = z.object({
  fileName: z.string().trim().min(1),
  contentType: z.literal('application/pdf'),
  sizeBytes: z.number().int().positive().max(25 * 1024 * 1024),
}).strict()
export const executeAgreementSchema = z.object({ sessionId: z.string().trim().min(1) }).strict()

export type CreateAgreementInput = z.infer<typeof createAgreementSchema>
export type UpdateAgreementInput = z.infer<typeof updateAgreementSchema>
export type AgreementStatus = (typeof agreementStatuses)[number]
