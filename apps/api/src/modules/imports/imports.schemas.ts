import { z } from 'zod'

import { IMPORT_SOURCES } from './import.types.js'

export const importSourceSchema = z.enum(IMPORT_SOURCES)
export const importJobStatusSchema = z.enum([
  'preview',
  'committing',
  'committed',
  'partial',
])
export const importFetchStatusSchema = z.enum([
  'fetching',
  'paused',
  'complete',
  'failed',
])
export const importJobRowKindSchema = z.enum(['work-item', 'time-entry'])
export const importJobRowStatusSchema = z.enum([
  'pending',
  'invalid',
  'succeeded',
  'failed',
])
export const externalImportLinkKindSchema = z.enum([
  'initiative',
  'initiative-project',
  'milestone',
  'comment',
  'attachment',
  'project-team',
])

export const createImportJobBodySchema = z.strictObject({
  source: importSourceSchema,
  projectId: z.string().trim().min(1).nullable().optional(),
  repositoryId: z.string().trim().min(1).nullable().optional(),
  filename: z.string().trim().max(255).nullable().optional(),
  /** Linear workspace URL slug, used to build issue URLs for CSV rows. */
  linearWorkspaceSlug: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/)
    .nullable()
    .optional(),
  content: z.string().min(1),
})

export type CreateImportJobBody = z.infer<typeof createImportJobBodySchema>

export const importJobParamsSchema = z.object({
  id: z.string().trim().min(1),
})

export const listImportJobsQuerySchema = z.strictObject({
  status: importJobStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
})

export type ListImportJobsQuery = z.infer<typeof listImportJobsQuerySchema>

export const startGitHubImportBodySchema = z.strictObject({
  repositoryId: z.string().trim().min(1),
  projectId: z.string().trim().min(1).nullable().optional(),
  includeComments: z.boolean().optional(),
  perPage: z.number().int().min(1).max(100).optional(),
  since: z.number().int().nonnegative().optional(),
})

export type StartGitHubImportBody = z.infer<typeof startGitHubImportBodySchema>

export const startLinearImportBodySchema = z.strictObject({
  /** Read-only Linear API key or OAuth access token. Sealed before storage. */
  token: z.string().trim().min(8).max(512),
  tokenType: z.enum(['api-key', 'oauth']).default('api-key'),
  projectId: z.string().trim().min(1).nullable().optional(),
  linearWorkspaceSlug: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/)
    .nullable()
    .optional(),
})

export type StartLinearImportBody = z.infer<typeof startLinearImportBodySchema>

/** Tolerant of the merged `organizationId` route param. */
export const linearJobParamsSchema = z.object({
  id: z.string().trim().min(1),
})

export const linearPersonParamsSchema = z.object({
  id: z.string().trim().min(1),
  linearId: z.string().trim().min(1).max(128),
})

export const linearPersonMappingBodySchema = z.strictObject({
  /** A 876 member id, or null to keep the person as historical attribution only. */
  userId: z.string().trim().min(1).nullable(),
})

export const linearReportQuerySchema = z.strictObject({
  format: z.enum(['json', 'csv']).default('json'),
})
