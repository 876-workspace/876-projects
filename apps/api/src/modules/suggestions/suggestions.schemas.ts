import {
  NEXT_ISSUE_LIMIT_DEFAULT,
  NEXT_ISSUE_LIMIT_MAX,
  NEXT_ISSUE_SCOPES,
} from '@876/projects/contracts'
import { z } from 'zod'

export const suggestionsParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
})

export const nextIssuesQuerySchema = z.strictObject({
  scope: z.enum(NEXT_ISSUE_SCOPES),
  id: z.string().trim().min(1),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(NEXT_ISSUE_LIMIT_MAX)
    .default(NEXT_ISSUE_LIMIT_DEFAULT),
})
