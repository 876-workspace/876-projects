import { z } from 'zod'
import { effectiveTaskProjection } from './work-lints.js'

/**
 * 876 Projects Work Structure v3 — canonical step kinds, task classes,
 * authorization model, derived activity and Live headline selection.
 *
 * Tracking mechanics describe neither the user's work nor runtime telemetry
 * and must not leak into the work breakdown. Activity is a server projection,
 * never a model-maintained record.
 */

// ---------------------------------------------------------------------------
// Step kinds (v3)
// ---------------------------------------------------------------------------

export const STEP_KINDS_V3 = [
  'plan',
  'research',
  'implement',
  'fix',
  'verify',
  'review',
  'integrate',
  'handoff',
] as const
export const stepKindV3Schema = z.enum(STEP_KINDS_V3)
export type StepKindV3 = z.infer<typeof stepKindV3Schema>

/** Legacy structural kinds retained for backward compatibility. */
export const STEP_KINDS_LEGACY = ['group', 'gate'] as const
export type StepKindLegacy = (typeof STEP_KINDS_LEGACY)[number]

export function isSemanticStepKind(kind: string | null | undefined): boolean {
  return kind != null && (STEP_KINDS_V3 as readonly string[]).includes(kind)
}

// ---------------------------------------------------------------------------
// Task classes (v3)
// ---------------------------------------------------------------------------

export const TASK_CLASSES = [
  'work',
  'verification',
  'integration',
  'system',
  'correction',
] as const
export const taskClassSchema = z.enum(TASK_CLASSES)
export type TaskClass = z.infer<typeof taskClassSchema>

export const DEFAULT_TASK_CLASS: TaskClass = 'work'

/** Classes that count toward Issue progress and Live projection. */
export const SEMANTIC_TASK_CLASSES: readonly TaskClass[] = [
  'work',
  'verification',
  'integration',
  'correction',
]

export function isSemanticTaskClass(
  taskClass: string | null | undefined
): boolean {
  if (taskClass == null) return true
  return (SEMANTIC_TASK_CLASSES as readonly string[]).includes(taskClass)
}

// ---------------------------------------------------------------------------
// Authorization model (v3)
// ---------------------------------------------------------------------------

export const AUTHORIZED_ACTIONS = [
  'record',
  'plan',
  'investigate',
  'implement',
  'fix',
  'verify',
  'review',
  'integrate',
  'document',
] as const
export const authorizedActionSchema = z.enum(AUTHORIZED_ACTIONS)
export type AuthorizedAction = z.infer<typeof authorizedActionSchema>

export const prohibitionSchema = z.string().trim().min(1)
export type Prohibition = z.infer<typeof prohibitionSchema>

export const WELL_KNOWN_PROHIBITIONS = ['merge', 'deploy', 'push'] as const

export const authorizationEventSchema = z.strictObject({
  id: z.string().min(1),
  sessionId: z.string().min(1),
  at: z.number().int().nonnegative(),
  authorizedActions: z
    .array(authorizedActionSchema)
    .describe('Actions explicitly granted by the user; grants accumulate.'),
  prohibitions: z
    .array(prohibitionSchema)
    .describe(
      'Explicit prohibitions to add; omission never lifts an existing prohibition.'
    ),
  revokes: z
    .array(authorizedActionSchema)
    .default([])
    .describe('Previously granted actions to revoke.'),
  liftProhibitions: z
    .array(prohibitionSchema)
    .default([])
    .describe('Prohibitions explicitly lifted by new user authorization.'),
  evidenceQuote: z
    .string()
    .min(1)
    .max(2000)
    .describe('Exact user evidence supporting the authorization change.'),
  source: z
    .enum(['user', 'hook', 'operator'])
    .describe('Provenance of the recorded authorization evidence.'),
})
export type AuthorizationEvent = z.infer<typeof authorizationEventSchema>

export type CurrentPermission = {
  authorizedActions: AuthorizedAction[]
  prohibitions: string[]
}

export const authorizationRecordSchema = authorizationEventSchema
  .omit({ id: true, sessionId: true, at: true })
  .extend({
    issueId: z
      .string()
      .min(1)
      .describe('Issue ID or identifier receiving the authorization.'),
    sourceRef: z
      .string()
      .min(1)
      .max(300)
      .describe('Stable idempotency key for this authorization event.'),
  })
export type AuthorizationRecord = z.input<typeof authorizationRecordSchema>

export const sessionAuthorizationSchema = z.object({
  object: z.literal('session-authorization'),
  sessionId: z.string(),
  issueId: z.string(),
  events: z.array(authorizationEventSchema),
  permission: z.object({
    authorizedActions: z.array(authorizedActionSchema),
    prohibitions: z.array(prohibitionSchema),
  }),
})

/**
 * Derive current permission from the dated authorization event log.
 * Grants and prohibitions accumulate. Removing either requires an explicit
 * revoke or lift, so unrelated follow-up work cannot erase a merge prohibition.
 */
export function deriveCurrentPermission(
  events: AuthorizationEvent[]
): CurrentPermission {
  const sorted = [...events].sort((a, b) => a.at - b.at)
  const grants = new Set<AuthorizedAction>()
  const prohibitions = new Set<string>()
  for (const event of sorted) {
    for (const action of event.authorizedActions) grants.add(action)
    for (const action of event.revokes ?? []) grants.delete(action)
    for (const prohibition of event.liftProhibitions ?? [])
      prohibitions.delete(prohibition)
    for (const prohibition of event.prohibitions) prohibitions.add(prohibition)
  }
  return {
    authorizedActions: [...grants],
    prohibitions: [...prohibitions],
  }
}

export function isActionAuthorized(
  permission: CurrentPermission,
  action: AuthorizedAction
): boolean {
  if (permission.prohibitions.includes(action)) return false
  return permission.authorizedActions.includes(action)
}

export function isProhibited(
  permission: CurrentPermission,
  prohibition: string
): boolean {
  return permission.prohibitions.includes(prohibition)
}

/** `verify` is implied by `implement` or `fix`. */
export function canVerify(permission: CurrentPermission): boolean {
  if (isProhibited(permission, 'verify')) return false
  return (
    isActionAuthorized(permission, 'verify') ||
    isActionAuthorized(permission, 'implement') ||
    isActionAuthorized(permission, 'fix')
  )
}

/** Merge requires `integrate` plus no `merge` prohibition. */
export function canMerge(permission: CurrentPermission): boolean {
  return (
    isActionAuthorized(permission, 'integrate') &&
    !isProhibited(permission, 'merge')
  )
}

// ---------------------------------------------------------------------------
// Work authorization eligibility
// ---------------------------------------------------------------------------

/** Actions whose sessions may record authorized work without an implementation Run. */
const AUTHORIZED_WITHOUT_RUN: readonly AuthorizedAction[] = [
  'plan',
  'investigate',
  'review',
]

/** Actions that require an implementation Run for authorized work. */
const AUTHORIZED_WITH_RUN: readonly AuthorizedAction[] = [
  'implement',
  'fix',
  'verify',
  'integrate',
]

export type WorkAuthorizationEligibility =
  | { eligible: false; reason: 'record-only' | 'no-authorization' }
  | { eligible: true; requiresRun: boolean }

export function checkWorkAuthorizationEligibility(
  permission: CurrentPermission
): WorkAuthorizationEligibility {
  const actions = permission.authorizedActions.filter((action) =>
    isActionAuthorized(permission, action)
  )
  if (actions.length === 0)
    return { eligible: false, reason: 'no-authorization' }
  const substantive = actions.filter((action) => action !== 'record')
  if (substantive.length === 0)
    return { eligible: false, reason: 'record-only' }
  const needsRun = substantive.some((action) =>
    (AUTHORIZED_WITH_RUN as readonly string[]).includes(action)
  )
  const authorizedWithoutRun = substantive.some((action) =>
    (AUTHORIZED_WITHOUT_RUN as readonly string[]).includes(action)
  )
  if (needsRun) return { eligible: true, requiresRun: true }
  if (authorizedWithoutRun) return { eligible: true, requiresRun: false }
  return { eligible: false, reason: 'no-authorization' }
}

// ---------------------------------------------------------------------------
// Activity pill vocabulary (v3 §13)
// ---------------------------------------------------------------------------

export const ACTIVITY_PILLS = [
  'Getting ready',
  'Planning',
  'Researching',
  'Implementing',
  'Applying fixes',
  'Reviewing',
  'Verifying',
  'Integrating',
  'Handoff',
  'Awaiting review',
  'Checking CI',
  'CI failed',
  'Updating PR',
  'Resolving conflicts',
  'Merging PR',
] as const
export type ActivityPill = (typeof ACTIVITY_PILLS)[number]

const STEP_KIND_TO_PILL: Record<StepKindV3, ActivityPill> = {
  plan: 'Planning',
  research: 'Researching',
  implement: 'Implementing',
  fix: 'Applying fixes',
  verify: 'Verifying',
  review: 'Reviewing',
  integrate: 'Integrating',
  handoff: 'Handoff',
}

export function pillForStepKind(
  kind: string | null | undefined
): ActivityPill | null {
  if (kind == null) return null
  return (STEP_KIND_TO_PILL as Record<string, ActivityPill>)[kind] ?? null
}

// ---------------------------------------------------------------------------
// GitHub-derived activity (v3 §22)
// ---------------------------------------------------------------------------

export type GitHubActivityInput = {
  checksPending?: boolean
  checksFailed?: boolean
  reviewRequested?: boolean
  mergeRunning?: boolean
  conflictsActive?: boolean
  sessionIdle?: boolean
}

export type GitHubActivity = { pill: ActivityPill; github: true } | null

export function deriveGitHubActivity(
  input: GitHubActivityInput | null | undefined
): GitHubActivity {
  if (input == null) return null
  if (input.conflictsActive)
    return { pill: 'Resolving conflicts', github: true }
  if (input.mergeRunning) return { pill: 'Merging PR', github: true }
  if (input.checksFailed) return { pill: 'CI failed', github: true }
  if (input.checksPending) return { pill: 'Checking CI', github: true }
  if (input.reviewRequested && input.sessionIdle)
    return { pill: 'Awaiting review', github: true }
  return null
}

// ---------------------------------------------------------------------------
// Derived activity projection (v3 §12)
// ---------------------------------------------------------------------------

export type ActivityProjectionInput = {
  github?: GitHubActivityInput | null
  activeStepKind?: string | null
  activeStepTitle?: string | null
  activeTaskActiveForm?: string | null
  activeTaskClass?: TaskClass | null
  startupFallback?: boolean
  runStatus?: string | null
}

export type ActivityProjection = {
  pill: ActivityPill | string
  detail: string | null
  github: boolean
}

const RUN_STATUS_FALLBACK_PILL: Record<string, string> = {
  planning: 'Planning',
  implementing: 'Implementing',
  verifying: 'Verifying',
  blocked: 'Blocked',
}

/**
 * Precedence: GitHub-derived → active Step.kind → active Task.activeForm →
 * startup fallback ("Getting ready") → Run status fallback.
 */
export function deriveActivity(
  input: ActivityProjectionInput
): ActivityProjection {
  const githubActivity = deriveGitHubActivity(input.github)
  if (githubActivity)
    return { pill: githubActivity.pill, detail: null, github: true }

  const stepPill = pillForStepKind(input.activeStepKind)
  if (stepPill)
    return {
      pill: stepPill,
      detail: input.activeStepTitle ?? input.activeTaskActiveForm ?? null,
      github: false,
    }

  if (input.activeTaskActiveForm && input.activeTaskClass !== 'system')
    return {
      pill:
        input.activeTaskClass === 'verification'
          ? 'Verifying'
          : input.activeTaskClass === 'integration'
            ? 'Integrating'
            : 'Implementing',
      detail: input.activeTaskActiveForm,
      github: false,
    }

  if (input.startupFallback)
    return { pill: 'Getting ready', detail: null, github: false }

  const runPill =
    (input.runStatus != null
      ? RUN_STATUS_FALLBACK_PILL[input.runStatus]
      : undefined) ?? 'Getting ready'
  return { pill: runPill, detail: null, github: false }
}

// ---------------------------------------------------------------------------
// Getting ready derivation (v3 §11)
// ---------------------------------------------------------------------------

export type GettingReadyInput = {
  authorizedForSubstantiveWork: boolean
  assignmentBound: boolean
  sessionStarted: boolean
  hasSemanticActivity: boolean
  blockedOrLost: boolean
}

export function deriveGettingReady(input: GettingReadyInput): boolean {
  return (
    input.authorizedForSubstantiveWork &&
    input.assignmentBound &&
    input.sessionStarted &&
    !input.hasSemanticActivity &&
    !input.blockedOrLost
  )
}

// ---------------------------------------------------------------------------
// Live headline selection (v3 §24)
// ---------------------------------------------------------------------------

export type HeadlineTaskInput = {
  headlineEligible?: boolean
  title: string
  activeForm?: string | null
  status: string
  taskClass?: string | null
  lintFlagged?: boolean
}

export type HeadlineSelectionInput = {
  tasks: HeadlineTaskInput[]
  activeStepTitle?: string | null
  issueTitle: string
}

/**
 * Precedence: in-progress work/verification/integration Task.activeForm →
 * active Step title → Issue title. Skips system class, lint-flagged
 * bookkeeping tasks, permission text and side requests.
 */
export function selectLiveHeadline(input: HeadlineSelectionInput): string {
  const active = input.tasks.find(
    (task) =>
      task.status === 'in-progress' &&
      isSemanticTaskClass(task.taskClass) &&
      (task.headlineEligible ??
        effectiveTaskProjection(task).headlineEligible) &&
      !task.lintFlagged
  )
  if (active) return active.activeForm?.trim() || active.title
  if (input.activeStepTitle?.trim()) return input.activeStepTitle.trim()
  return input.issueTitle
}
