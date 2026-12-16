import { z } from 'zod'

export const ISSUE_DEPENDENCY_TYPES = [
  'finish-to-start',
  'start-to-start',
  'finish-to-finish',
  'start-to-finish',
] as const

/** What releases a dependency: the predecessor is done, merged, deployed or accepted. */
export const ISSUE_DEPENDENCY_SATISFIED_WHEN = [
  'completed',
  'merged',
  'deployed',
  'accepted',
] as const

/**
 * The organization's rule for a status change that goes against dependency
 * order: warn (the change is saved and carries a warning) or block (refused).
 */
export const dependencyOrderPolicySchema = z.enum(['warn', 'block'])
export type DependencyOrderPolicy = z.infer<typeof dependencyOrderPolicySchema>
export const dependencyOrderPolicyPayloadSchema = z.strictObject({
  policy: dependencyOrderPolicySchema,
})

/**
 * How a status update treats an out-of-order change under the warn policy:
 * proceed (the default) saves it and returns `dependencyWarning`; ask refuses
 * it with `projects/issue-dependency-order-unconfirmed` so a person can confirm.
 */
export const dependencyOrderModeSchema = z.enum(['ask', 'proceed'])
export type DependencyOrderMode = z.infer<typeof dependencyOrderModeSchema>

/** start: the Issue moves into a started state; complete: into a completed state. */
export const dependencyOrderTransitionSchema = z.enum(['start', 'complete'])
export type DependencyOrderTransition = z.infer<
  typeof dependencyOrderTransitionSchema
>

export const dependencyOrderPredecessorSchema = z.object({
  id: z.string(),
  identifier: z.string(),
  title: z.string(),
  status: z.string(),
  satisfiedWhen: z.enum(ISSUE_DEPENDENCY_SATISFIED_WHEN),
  /** What the dependency still waits for: the predecessor to start or to finish. */
  waitingFor: z.enum(['start', 'finish']),
})
export type DependencyOrderPredecessor = z.infer<
  typeof dependencyOrderPredecessorSchema
>

const predecessorList = z.array(dependencyOrderPredecessorSchema).optional()

export const dependencyOrderWarningSchema = z.object({
  transition: dependencyOrderTransitionSchema,
  /** Open predecessors grouped by dependency type; types with none are absent. */
  predecessorsByType: z.object({
    'finish-to-start': predecessorList,
    'start-to-start': predecessorList,
    'finish-to-finish': predecessorList,
    'start-to-finish': predecessorList,
  }),
})
export type DependencyOrderWarning = z.infer<
  typeof dependencyOrderWarningSchema
>
