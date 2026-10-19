import { z } from 'zod'

export const pullRequestChangeSchema = z.object({
  action: z.enum(['opened', 'reopened', 'synchronize']),
  installation: z.object({
    id: z.number().int().positive().refine(Number.isSafeInteger),
  }),
  repository: z.object({
    id: z.number().int().positive().refine(Number.isSafeInteger),
  }),
  pull_request: z.object({
    number: z.number().int().positive().refine(Number.isSafeInteger),
    html_url: z.url(),
  }),
})
