import { z } from 'zod'

const questionKey = z
  .string()
  .trim()
  .regex(/^[a-z][a-z0-9-]{0,63}$/)
const questionBase = {
  key: questionKey,
  label: z
    .string()
    .trim()
    .min(1)
    .max(90)
    .regex(/^[^\r\n]+$/),
  required: z.boolean(),
}
const choices = z
  .array(
    z
      .string()
      .trim()
      .min(1)
      .max(90)
      .regex(/^[^\r\n]+$/)
  )
  .min(2)
  .max(15)
  .refine(
    (values) => new Set(values).size === values.length,
    'Options must be unique.'
  )
const questions = z
  .array(
    z.discriminatedUnion('kind', [
      z.strictObject({ ...questionBase, kind: z.literal('text') }),
      z.strictObject({ ...questionBase, kind: z.literal('textarea') }),
      z.strictObject({
        ...questionBase,
        kind: z.literal('select'),
        options: choices,
      }),
    ])
  )
  .max(12)
  .refine(
    (rows) => new Set(rows.map((row) => row.key)).size === rows.length,
    'Question keys must be unique.'
  )

export const createIssueIntakeFormSchema = z.strictObject({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(400).optional(),
  questions,
})
export type CreateIssueIntakeFormInput = z.input<
  typeof createIssueIntakeFormSchema
>
export type IssueIntakeQuestion = z.infer<typeof questions>[number]
export const issueIntakeFormSchema = z.object({
  object: z.literal('projects.issue-intake-form'),
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  questions,
  closedAt: z.number().int().positive().nullable(),
  createdAt: z.number().int().positive(),
})
export const issueIntakeFormsSchema = z.array(issueIntakeFormSchema)
export type IssueIntakeForm = z.infer<typeof issueIntakeFormSchema>

export const submitIssueIntakeFormSchema = z.strictObject({
  requestId: z.uuid(),
  title: z.string().trim().min(1).max(300),
  answers: z
    .record(questionKey, z.string().trim().max(2000))
    .refine((record) => Object.keys(record).length <= 12, 'Too many answers.'),
})
export type SubmitIssueIntakeFormInput = z.input<
  typeof submitIssueIntakeFormSchema
>
export const issueIntakeReceiptSchema = z.object({
  object: z.literal('projects.issue-intake-receipt'),
  issueId: z.string(),
  identifier: z.string(),
})
export type IssueIntakeReceipt = z.infer<typeof issueIntakeReceiptSchema>
