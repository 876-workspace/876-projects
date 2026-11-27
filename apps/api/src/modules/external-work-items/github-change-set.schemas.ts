import { z } from 'zod'
import { referencesSchema } from '../development-links/magic-words.js'

export const externalPublicationStatusSchema = z.enum([
  'reserved',
  'attempting',
  'remote-created',
  'linked',
])
export const externalWorkItemLinkKindSchema = z.enum(['issue', 'work-item'])

export const pullRequestChangeSchema = z.object({
  action: z.enum([
    'opened',
    'reopened',
    'synchronize',
    'edited',
    'closed',
    'ready_for_review',
    'converted_to_draft',
    'review_requested',
    'review_request_removed',
    'labeled',
    'unlabeled',
  ]),
  installation: z.object({
    id: z.number().int().positive().refine(Number.isSafeInteger),
  }),
  repository: z.object({
    id: z.number().int().positive().refine(Number.isSafeInteger),
  }),
  pull_request: z.object({
    number: z.number().int().positive().refine(Number.isSafeInteger),
    html_url: z.url(),
    title: z.string().optional(),
    body: z.string().nullable().optional(),
    references: referencesSchema.optional(),
    teamNewKeys: z.array(z.string()).max(20).optional(),
    draft: z.boolean().optional(),
    merged: z.boolean().optional(),
    head: z.object({ ref: z.string(), sha: z.string().optional() }).optional(),
  }),
})
