import { z } from 'zod'
import {
  AGENT_SESSION_STAGES,
  AGENT_SESSION_OUTCOMES,
} from '@876/projects/contracts'

const title = z.string().trim().min(1).max(300)
const identity = z.strictObject({
  harness: z.string().min(1).optional(),
  harnessVersion: z.string().min(1).optional(),
  model: z.string().min(1).optional(),
  reasoningEffort: z.string().min(1).optional(),
  role: z.string().min(1).optional(),
  source: z.enum(['observed', 'reported']).optional(),
})
export const startSchema = z.strictObject({
  title: title.max(200),
  plan: z.array(title).max(50).optional(),
  stage: z.enum(['planning', 'implementing']).optional(),
  projectId: z.string().min(1).optional(),
  projectKey: z.string().min(1).optional(),
  issueKey: z.string().min(1).optional(),
  goalId: z.string().min(1).optional(),
  parentSessionId: z.string().min(1).optional(),
  summary: z.string().optional(),
  identity: identity.optional(),
})
export const updateSchema = z.strictObject({
  stage: z.enum(AGENT_SESSION_STAGES).optional(),
  note: z.string().max(1000).optional(),
  tasks: z
    .array(
      z.strictObject({
        title,
        status: z.enum(['pending', 'in_progress', 'done', 'skipped']),
      })
    )
    .max(50)
    .optional(),
  identity: identity.optional(),
})
export const endSchema = z.strictObject({
  outcome: z.enum(AGENT_SESSION_OUTCOMES),
  summary: z.string().max(2000),
})
export const listSchema = z.strictObject({
  rootId: z.string().min(1).optional(),
  projectId: z.string().min(1).optional(),
  state: z.enum(['live', 'ended', 'all']).optional(),
  harness: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).optional(),
})
export const paramsSchema = z.object({
  organizationId: z.string().min(1),
  sessionId: z.string().min(1),
})
