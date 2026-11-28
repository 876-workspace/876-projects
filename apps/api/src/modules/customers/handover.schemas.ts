import { z } from 'zod'

export const HANDOVER_CHECKLIST_CATEGORIES = [
  'repo_transfer',
  'domain',
  'dns',
  'hosting',
  'analytics',
  'backups',
  'credentials',
  'documentation',
] as const

export type HandoverChecklistCategory =
  (typeof HANDOVER_CHECKLIST_CATEGORIES)[number]

export const HANDOVER_STANDARD_SEED_CATEGORIES = [
  'repo_transfer',
  'domain',
  'dns',
  'hosting',
  'analytics',
  'backups',
  'documentation',
] as const satisfies readonly Exclude<HandoverChecklistCategory, 'credentials'>[]

export const HANDOVER_CHECKLIST_STATUSES = [
  'pending',
  'completed',
  'not_applicable',
] as const

export type HandoverChecklistStatus =
  (typeof HANDOVER_CHECKLIST_STATUSES)[number]

export const VAULT_POINTER_REGEX =
  /^vault:\/\/[a-z0-9][a-z0-9-]*\/[A-Za-z0-9._/-]{1,200}$/

export const SECRET_HEADER_OR_ASSIGNMENT_REGEX =
  /-----BEGIN (?:[A-Z ]* )?PRIVATE KEY-----|\b(?:password|token)\s*=/i

export const LONG_NO_SPACE_TOKEN_REGEX = /\S{121}/

export function isValidVaultPointer(value: string): boolean {
  return VAULT_POINTER_REGEX.test(value)
}

export function containsSecretShape(value: string): boolean {
  return (
    SECRET_HEADER_OR_ASSIGNMENT_REGEX.test(value) ||
    LONG_NO_SPACE_TOKEN_REGEX.test(value)
  )
}

export const handoverChecklistCategorySchema = z.enum(
  HANDOVER_CHECKLIST_CATEGORIES
)

export const handoverChecklistStatusSchema = z.enum(HANDOVER_CHECKLIST_STATUSES)

const idFieldSchema = z.string().trim().min(1).max(191)

const documentationUrlSchema = z
  .string()
  .trim()
  .url()
  .max(2048)
  .refine((value) => /^https?:\/\//i.test(value), {
    message: 'documentationUrl must use http or https',
  })

const normalizedNotesSchema = z
  .string()
  .trim()
  .max(5000)
  .transform((value) => (value.length === 0 ? null : value))

export const createHandoverItemInputSchema = z.strictObject({
  category: handoverChecklistCategorySchema,
  title: z.string().trim().min(1).max(200),
  status: handoverChecklistStatusSchema.optional(),
  required: z.boolean().optional(),
  vaultPointer: z.string().trim().nullable().optional(),
  documentationUrl: documentationUrlSchema.nullable().optional(),
  projectsDocId: idFieldSchema.nullable().optional(),
  storageFileId: idFieldSchema.nullable().optional(),
  notes: normalizedNotesSchema.nullable().optional(),
})

export const updateHandoverItemInputSchema = createHandoverItemInputSchema.partial()

export const initializeHandoverChecklistSchema = z.strictObject({}).optional()

export type HandoverSecuritySubject = {
  category: string
  title: string
  notes?: string | null
  vaultPointer?: string | null
  documentationUrl?: string | null
  projectsDocId?: string | null
  storageFileId?: string | null
}

export type HandoverSecurityValidationResult =
  | { ok: true }
  | { ok: false; param: string; description: string }

/**
 * Enforces D19 vault pointer and secret-shape constraints on handover items.
 */
export function validateHandoverItemSecurity(
  input: HandoverSecuritySubject
): HandoverSecurityValidationResult {
  if (containsSecretShape(input.title)) {
    return {
      ok: false,
      param: 'title',
      description:
        'Handover item title must not contain private keys, password/token assignments, or long secret tokens.',
    }
  }

  if (input.notes != null && containsSecretShape(input.notes)) {
    return {
      ok: false,
      param: 'notes',
      description:
        'Handover item notes must not contain private keys, password/token assignments, or long secret tokens.',
    }
  }

  if (input.vaultPointer !== undefined && input.vaultPointer !== null) {
    if (!isValidVaultPointer(input.vaultPointer)) {
      return {
        ok: false,
        param: 'vaultPointer',
        description:
          'vaultPointer must match ^vault://[a-z0-9][a-z0-9-]*/[A-Za-z0-9._/-]{1,200}$.',
      }
    }
    if (input.category !== 'credentials') {
      return {
        ok: false,
        param: 'vaultPointer',
        description:
          'vaultPointer may only be set on items with category "credentials".',
      }
    }
  }

  if (input.category === 'credentials') {
    if (!input.vaultPointer || !isValidVaultPointer(input.vaultPointer)) {
      return {
        ok: false,
        param: 'vaultPointer',
        description:
          'Credential handover items require a valid vault:// pointer.',
      }
    }
    if (input.storageFileId != null) {
      return {
        ok: false,
        param: 'storageFileId',
        description:
          'Credential handover items must not reference a storageFileId.',
      }
    }
    if (input.projectsDocId != null) {
      return {
        ok: false,
        param: 'projectsDocId',
        description:
          'Credential handover items must not reference a projectsDocId.',
      }
    }
    if (input.documentationUrl != null) {
      return {
        ok: false,
        param: 'documentationUrl',
        description:
          'Credential handover items must not reference a documentationUrl.',
      }
    }
  }

  return { ok: true }
}

export const createHandoverItemSchema = createHandoverItemInputSchema.superRefine(
  (data, ctx) => {
    const check = validateHandoverItemSecurity(data)
    if (!check.ok) {
      ctx.addIssue({
        code: 'custom',
        path: [check.param],
        message: check.description,
      })
    }
  }
)

export const updateHandoverItemSchema = updateHandoverItemInputSchema.superRefine(
  (data, ctx) => {
    if (data.title !== undefined && containsSecretShape(data.title)) {
      ctx.addIssue({
        code: 'custom',
        path: ['title'],
        message:
          'Handover item title must not contain private keys, password/token assignments, or long secret tokens.',
      })
    }
    if (data.notes != null && containsSecretShape(data.notes)) {
      ctx.addIssue({
        code: 'custom',
        path: ['notes'],
        message:
          'Handover item notes must not contain private keys, password/token assignments, or long secret tokens.',
      })
    }
    if (data.vaultPointer !== undefined && data.vaultPointer !== null) {
      if (!isValidVaultPointer(data.vaultPointer)) {
        ctx.addIssue({
          code: 'custom',
          path: ['vaultPointer'],
          message:
            'vaultPointer must match ^vault://[a-z0-9][a-z0-9-]*/[A-Za-z0-9._/-]{1,200}$.',
        })
      } else if (data.category !== undefined && data.category !== 'credentials') {
        ctx.addIssue({
          code: 'custom',
          path: ['vaultPointer'],
          message:
            'vaultPointer may only be set on items with category "credentials".',
        })
      }
    }
    if (data.category === 'credentials') {
      if (data.vaultPointer === null || (data.vaultPointer !== undefined && !isValidVaultPointer(data.vaultPointer))) {
        ctx.addIssue({
          code: 'custom',
          path: ['vaultPointer'],
          message:
            'Credential handover items require a valid vault:// pointer.',
        })
      }
      if (data.storageFileId != null) {
        ctx.addIssue({
          code: 'custom',
          path: ['storageFileId'],
          message:
            'Credential handover items must not reference a storageFileId.',
        })
      }
      if (data.projectsDocId != null) {
        ctx.addIssue({
          code: 'custom',
          path: ['projectsDocId'],
          message:
            'Credential handover items must not reference a projectsDocId.',
        })
      }
      if (data.documentationUrl != null) {
        ctx.addIssue({
          code: 'custom',
          path: ['documentationUrl'],
          message:
            'Credential handover items must not reference a documentationUrl.',
        })
      }
    }
  }
)

export type CreateHandoverItemInput = z.infer<typeof createHandoverItemInputSchema>
export type UpdateHandoverItemInput = z.infer<typeof updateHandoverItemInputSchema>
export type InitializeHandoverChecklistInput = z.infer<
  typeof initializeHandoverChecklistSchema
>
