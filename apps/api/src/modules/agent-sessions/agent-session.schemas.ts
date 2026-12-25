import { harnessCatalogKey } from '@876/projects/ai-catalog/seed'
import { z } from 'zod'
import {
  AGENT_ACTIVITY_KINDS,
  AGENT_ACTIVITY_SOURCES,
  AGENT_SESSION_STAGES,
  AGENT_SESSION_OUTCOMES,
} from '@876/projects/contracts'
import { AGENT_END_REASONS } from '@876/projects/agent-end-reason'

// Canonical keys win when both spellings are supplied.
const aliases = (value: unknown) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value
  const result = { ...value } as Record<string, unknown>
  for (const key of Object.keys(result)) {
    const camel = key.replace(/_([a-z])/g, (_, letter: string) =>
      letter.toUpperCase()
    )
    if (camel !== key) {
      if (!(camel in result)) result[camel] = result[key]
      delete result[key]
    }
  }
  return result
}
const object = <T extends z.ZodRawShape>(shape: T) =>
  z.preprocess(aliases, z.strictObject(shape))
const enumValue = <const T extends readonly [string, ...string[]]>(
  field: string,
  values: T
) =>
  z.preprocess(
    (value) => (typeof value === 'string' ? value.toLowerCase() : value),
    z.enum(values, { error: `${field}: accepted values: ${values.join(', ')}` })
  )
const singleArray = (value: unknown) =>
  typeof value === 'string' ? [value] : value
const title = z.string().trim().min(1).max(300)
const identity = object({
  // Every write stores the catalog key of a tool (D06).
  harness: z.string().min(1).transform(harnessCatalogKey).optional(),
  harnessVersion: z.string().min(1).optional(),
  model: z.string().min(1).optional(),
  reasoningEffort: z.string().min(1).optional(),
  role: z.string().min(1).optional(),
  source: enumValue('source', ['observed', 'reported']).optional(),
})
export const nativeRefSchema = z
  .string()
  .trim()
  .min(3)
  .max(300)
  .regex(
    /^[a-z0-9][a-z0-9_-]*:[^#\s]+(?:#[^\s]+)?$/i,
    'nativeRef must match <harness>:<nativeSessionId>[#<agentId>]'
  )

export const parentRefSchema = z.union([
  object({ sessionId: z.string().min(1) }),
  object({ nativeRef: nativeRefSchema }),
])

export const startSchema = object({
  title: title.max(200),
  plan: z.preprocess(singleArray, z.array(title).max(50)).optional(),
  tasks: z
    .array(
      object({
        title,
        status: enumValue('status', [
          'pending',
          'in_progress',
          'done',
          'skipped',
        ]),
      })
    )
    .max(50)
    .optional(),
  stage: enumValue('stage', ['planning', 'implementing']).optional(),
  projectId: z.string().min(1).optional(),
  projectKey: z.string().min(1).optional(),
  issueKey: z.string().min(1).optional(),
  goalId: z.string().min(1).optional(),
  parent: parentRefSchema.optional(),
  nativeRef: nativeRefSchema.optional(),
  briefId: z.string().min(1).optional(),
  /** Hooks: join the project's standing Issue and never move a session off its own Issue. */
  unplanned: z.boolean().optional(),
  summary: z.string().optional(),
  threadRef: z.string().trim().min(1).max(200).optional(),
  runRef: z.string().trim().min(1).max(200).optional(),
  t3Thread: z.boolean().optional(),
  machineId: z.string().trim().min(1).max(200).optional(),
  pid: z.number().int().positive().optional(),
  pidStartTime: z.string().trim().min(1).max(200).optional(),
  /** Which harness account runs the session; shown on its Issue claim. */
  accountLabel: z.string().trim().min(1).max(200).optional(),
  /** Name teammates see on this session's Issue claim; the claim's owner user is the caller. */
  holderName: z.string().trim().min(1).max(200).optional(),
  /** Path globs the session declares it will change; overlapping live claims are refused. */
  scope: z.array(z.string().trim().min(1).max(500)).max(200).optional(),
  repository: z.string().trim().min(1).max(300).optional(),
  branch: z.string().trim().min(1).max(300).optional(),
  /** Share a claimed Issue: the same delivery, a reviewer or a fix pass. */
  join: z.boolean().optional(),
  identity: identity.optional(),
})
const activity = object({
  // Sanitized and capped again in the service; this only bounds the payload.
  text: z.string().max(1000),
  kind: enumValue('kind', AGENT_ACTIVITY_KINDS),
  source: enumValue('source', AGENT_ACTIVITY_SOURCES),
  at: z.number().int().positive().optional(),
  title: z.string().max(1000).optional(),
})
export const updateSchema = object({
  title: title.max(200).optional(),
  activity: activity.optional(),
  stage: enumValue('stage', AGENT_SESSION_STAGES).optional(),
  note: z.string().max(1000).optional(),
  tasks: z
    .array(
      object({
        title,
        issueId: z.string().trim().min(1).optional(),
        workerExecutionIds: z
          .array(z.string().trim().min(1))
          .max(50)
          .optional(),
        status: enumValue('status', [
          'pending',
          'in_progress',
          'done',
          'skipped',
        ]),
      })
    )
    .max(50)
    .optional(),
  identity: identity.optional(),
  identityNativeRef: nativeRefSchema.optional(),
  identityNativePid: z.number().int().positive().optional(),
  parentId: z.string().trim().min(1).nullable().optional(),
  issueKey: z.string().trim().min(1).optional(),
  projectId: z.string().trim().min(1).optional(),
  projectKey: z.string().trim().min(1).optional(),
  goalId: z.string().trim().min(1).optional(),
  join: z.boolean().optional(),
})
export const endSchema = object({
  outcome: enumValue('outcome', AGENT_SESSION_OUTCOMES),
  summary: z.string().max(2000),
  endReason: enumValue('endReason', AGENT_END_REASONS).optional(),
  endDetail: z.string().max(900).optional(),
  onlyUnowned: z.literal(true).optional(),
  acknowledgements: z
    .array(
      z
        .object({
          childId: z.string().trim().min(1),
          reason: z.string().trim().min(1).max(2000),
        })
        .strict()
    )
    .max(500)
    .optional(),
  changedPaths: z
    .preprocess(
      singleArray,
      z
        .array(z.string().max(500))
        .max(500)
        .transform((paths) => [...new Set(paths)])
    )
    .optional(),
})
export const listSchema = object({
  rootId: z.string().min(1).optional(),
  parentId: z.string().min(1).optional(),
  projectId: z.string().min(1).optional(),
  state: enumValue('state', ['live', 'ended', 'all']).optional(),
  harness: z.string().min(1).transform(harnessCatalogKey).optional(),
  limit: z.coerce.number().int().min(1).optional(),
})
export const liveSchema = object({
  scope: enumValue('scope', ['mine', 'team']).optional(),
  machine: z.string().trim().min(1).max(200).optional(),
})
/** `view=status` answers the session's state alone. */
export const retrieveSchema = z.object({
  view: z.enum(['status']).optional(),
})
export const paramsSchema = z.object({
  organizationId: z.string().min(1),
  sessionId: z.string().min(1),
})
