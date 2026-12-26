/**
 * Parameters of the live requests. The names are the literal ones of the query
 * string, so these are plain strict objects: the `object` helper of
 * agent-session.schemas.ts would change their spelling.
 */
import { harnessCatalogKey } from '@876/projects/ai-catalog/seed'
import { LIVE_LIMITS, LIVE_STATES } from '@876/projects/contracts'
import { z } from 'zod'

/** A key given once arrives as a string, a repeated one as an array. */
const repeated = <T extends z.ZodType>(item: T) =>
  z.preprocess(
    (value) => (typeof value === 'string' ? [value] : value),
    z.array(item).min(1)
  )
const limit = (max: number) => z.coerce.number().int().min(1).max(max)
const id = z.string().min(1)
const expand = repeated(z.string()).optional()

export const orchestratorParamsSchema = z.object({
  organizationId: id,
  orchestratorId: id,
})
export const agentParamsSchema = z.object({ organizationId: id, agentId: id })
export const organizationParamsSchema = z.object({ organizationId: id })

export const listOrchestratorsSchema = z.strictObject({
  scope: z.enum(['mine', 'team']).default('mine'),
  project: id.optional(),
  machine: id.optional(),
  harness: id.transform(harnessCatalogKey).optional(),
  limit: limit(LIVE_LIMITS.orchestrators.max).optional(),
  starting_after: id.optional(),
  'expand[]': expand,
})
export const retrieveRecordSchema = z.strictObject({ 'expand[]': expand })
export const listAgentsSchema = z.strictObject({
  'state[]': repeated(z.enum(LIVE_STATES)).optional(),
  parent: id.optional(),
  limit: limit(LIVE_LIMITS.agents.max).optional(),
  starting_after: id.optional(),
  'expand[]': expand,
})
export const listTodosSchema = z.strictObject({
  limit: limit(LIVE_LIMITS.todos.max).optional(),
  starting_after: id.optional(),
})

export type ListOrchestratorsInput = z.infer<typeof listOrchestratorsSchema>
export type RetrieveRecordInput = z.infer<typeof retrieveRecordSchema>
export type ListAgentsInput = z.infer<typeof listAgentsSchema>
export type ListTodosInput = z.infer<typeof listTodosSchema>
