/**
 * Path scopes are glob lists. Two scopes overlap when any glob of one can
 * match a path the other can match. Globs are compared by their literal
 * directory prefix (the segments before the first wildcard segment), which
 * errs toward reporting an overlap: a wildcard at the repository root
 * overlaps everything. An empty scope overlaps nothing.
 */
const WILDCARD = /[*?[\]{}!()]/

function literalPrefix(glob: string): string[] {
  const segments = glob
    .trim()
    .replace(/^\.\//, '')
    .replace(/^\/+/, '')
    .split('/')
    .filter(Boolean)
  const prefix: string[] = []
  for (const segment of segments) {
    if (WILDCARD.test(segment)) break
    prefix.push(segment)
  }
  return prefix
}

function isAncestorOrEqual(ancestor: string[], path: string[]): boolean {
  return (
    ancestor.length <= path.length &&
    ancestor.every((segment, index) => path[index] === segment)
  )
}

export function scopesOverlap(
  left: readonly string[],
  right: readonly string[]
): boolean {
  const rightPrefixes = right.filter((glob) => glob.trim()).map(literalPrefix)
  return left
    .filter((glob) => glob.trim())
    .map(literalPrefix)
    .some((a) =>
      rightPrefixes.some(
        (b) => isAncestorOrEqual(a, b) || isAncestorOrEqual(b, a)
      )
    )
}


/** An offline machine's uncommitted claims only warn after this long. */
export const OFFLINE_WARN_AFTER_SECONDS = 24 * 3600
/** A machine that has not beat for this long counts as offline (3 missed minute heartbeats and slack). */
export const MACHINE_OFFLINE_AFTER_SECONDS = 5 * 60

/** One holder of paths, from a live Issue claim or a checkout's uncommitted work. */
export type PathHolder = {
  kind: 'issue' | 'uncommitted'
  /** Issue identifier for `issue` claims. */
  issueIdentifier: string | null
  executionId: string | null
  /** The claimant's orchestrator session, so ancestry is known without a server call. */
  parentExecutionId: string | null
  /** The claimant's run, so one delivery's workers do not block each other. */
  runId: string | null
  ownerUserId: string | null
  ownerName: string | null
  harness: string | null
  accountLabel: string | null
  machineId: string | null
  machineLabel: string | null
  machinePrivate: boolean
  /** Hash of the checkout, for uncommitted work. */
  checkout: string | null
  repository: string
  branch: string | null
  paths: readonly string[]
  startedAt: number
  /** Last time the holder's machine or session was heard from. */
  lastSeenAt: number
}

export type PathCaller = {
  userId: string | null
  executionId: string | null
  /** The caller's orchestrators: a worker never conflicts with them. */
  ancestorExecutionIds: readonly string[]
  runId: string | null
  machineId: string | null
  /** The caller's own checkout; its uncommitted paths are the caller's own. */
  checkout: string | null
  /** The caller already holds a live Issue claim to extend. */
  hasClaim: boolean
}

export type ViewedHolder = {
  kind: PathHolder['kind']
  issue: string | null
  holder: string
  repository: string
  branch: string | null
  paths: string[]
  ageSeconds: number
  /** Shown only to the holder's own user. */
  machine?: string
  account?: string
  harness?: string
  /** True when the machine is private and the viewer is not its user. */
  privateMachine: boolean
  /** Set when the holder's machine is offline. */
  lastSeenSeconds?: number
}

export type PathVerdict = {
  decision: 'allow' | 'extend' | 'block'
  /** One line for the block, or for the warning that comes with an allow. */
  line: string | null
  holder: ViewedHolder | null
  warnings: ViewedHolder[]
}

function age(seconds: number): string {
  if (seconds < 90) return `${Math.max(0, Math.round(seconds))}s`
  if (seconds < 5400) return `${Math.round(seconds / 60)}m`
  if (seconds < 172800) return `${Math.round(seconds / 3600)}h`
  return `${Math.round(seconds / 86400)}d`
}

/**
 * What a viewer may see of a holder: the Issue, the holder's name,
 * repository, branch, paths and age, plus "private machine". Account and
 * machine details only for the holder's own user.
 */
export function viewHolder(
  holder: PathHolder,
  viewerUserId: string | null,
  now: number
): ViewedHolder {
  const own = viewerUserId !== null && holder.ownerUserId === viewerUserId
  const offline = now - holder.lastSeenAt > MACHINE_OFFLINE_AFTER_SECONDS
  return {
    kind: holder.kind,
    issue: holder.issueIdentifier,
    holder: holder.ownerName ?? (holder.kind === 'uncommitted' ? 'unattributed' : 'a teammate'),
    repository: holder.repository,
    branch: holder.branch,
    paths: [...holder.paths].slice(0, 10),
    ageSeconds: Math.max(0, now - holder.startedAt),
    ...(own
      ? {
          ...(holder.machineLabel || holder.machineId
            ? { machine: holder.machineLabel ?? holder.machineId! }
            : {}),
          ...(holder.accountLabel ? { account: holder.accountLabel } : {}),
          ...(holder.harness ? { harness: holder.harness } : {}),
        }
      : {}),
    privateMachine: !own && holder.machinePrivate,
    ...(holder.kind === 'uncommitted' && offline
      ? { lastSeenSeconds: Math.max(0, now - holder.lastSeenAt) }
      : {}),
  }
}

/** The one-line block or warning message. */
export function holderLine(
  view: ViewedHolder,
  severity: 'Blocked' | 'Warning'
): string {
  const what =
    view.kind === 'issue'
      ? `${view.issue ?? 'an Issue'} is claimed`
      : 'uncommitted changes'
  const where = [
    view.machine ? `on ${view.machine}` : view.privateMachine ? 'on a private machine' : null,
    view.branch ? `branch ${view.branch}` : null,
  ]
    .filter(Boolean)
    .join(', ')
  const seen =
    view.lastSeenSeconds !== undefined
      ? `, last seen ${age(view.lastSeenSeconds)} ago`
      : ''
  const choice =
    view.issue !== null
      ? `join with --join, wait with eight76 wait --issue ${view.issue}, or narrow your scope`
      : 'ask the holder, or narrow your scope'
  return `${severity}: ${what} by ${view.holder}${where ? ` (${where})` : ''}, ${age(view.ageSeconds)}${seen}. ${choice}.`
}

export type PathCheckInput = {
  path: string
  repository: string
  branch: string | null
  caller: PathCaller
  holders: readonly PathHolder[]
  /** The caller's own live claim scope, to avoid re-extending a covered path. */
  ownScope: readonly string[]
  now: number
}

/**
 * The server's decision for one edit. A holder blocks when it overlaps the
 * path on the same repository and branch, unless it is the caller's own or its
 * orchestrator's. A different branch only warns. An offline machine's
 * uncommitted claim warns instead of blocking after 24 hours. An unclaimed
 * path extends the caller's claim; with no claim it is allowed.
 */
export function decidePath(input: PathCheckInput): PathVerdict {
  const { caller } = input
  const own = new Set(
    [caller.executionId, ...caller.ancestorExecutionIds].filter(
      (id): id is string => id !== null
    )
  )
  const warnings: ViewedHolder[] = []
  let blocker: { view: ViewedHolder; holder: PathHolder } | null = null
  for (const holder of input.holders) {
    if (holder.repository !== input.repository) continue
    if (!scopesOverlap([input.path], holder.paths)) continue
    if (holder.executionId && own.has(holder.executionId)) continue
    if (
      holder.kind === 'uncommitted' &&
      caller.machineId !== null &&
      holder.machineId === caller.machineId &&
      holder.checkout !== null &&
      holder.checkout === caller.checkout
    )
      continue
    const view = viewHolder(holder, caller.userId, input.now)
    const sameBranch = (holder.branch ?? null) === (input.branch ?? null)
    const staleOffline =
      holder.kind === 'uncommitted' &&
      input.now - holder.lastSeenAt > OFFLINE_WARN_AFTER_SECONDS
    // An offline machine keeps blocking for its first 24 hours (it may come
    // back with the work); `last seen` is shown so people can judge.
    if (sameBranch && !staleOffline) {
      blocker ??= { view, holder }
    } else warnings.push(view)
  }
  if (blocker)
    return {
      decision: 'block',
      line: holderLine(blocker.view, 'Blocked'),
      holder: blocker.view,
      warnings,
    }
  const covered = scopesOverlap([input.path], input.ownScope)
  const decision = caller.hasClaim && !covered ? 'extend' : 'allow'
  return {
    decision,
    line: warnings[0] ? holderLine(warnings[0], 'Warning') : null,
    holder: null,
    warnings,
  }
}

/** Early release of an offline machine's claim: its owner or a project admin only. */
export function canReleaseEarly(input: {
  actorUserId: string | null
  actorIsProjectAdmin: boolean
  holderUserId: string | null
}): boolean {
  if (input.actorIsProjectAdmin) return true
  return input.actorUserId !== null && input.actorUserId === input.holderUserId
}

/**
 * A holder as one viewer may receive it, for the daemon's local index: other
 * people's account, machine and user id are dropped, leaving the Issue,
 * holder name, repository, branch, paths, age and the private-machine flag.
 */
export function redactHolder(
  holder: PathHolder,
  viewerUserId: string | null
): PathHolder {
  if (viewerUserId !== null && holder.ownerUserId === viewerUserId)
    return holder
  return {
    ...holder,
    ownerUserId: null,
    accountLabel: null,
    machineId: null,
    machineLabel: null,
    harness: null,
    checkout: null,
  }
}

/** The index the daemon caches; `version` changes whenever any claim does. */
export type PathIndex = {
  version: string
  viewerUserId: string | null
  holders: PathHolder[]
}

/** The orchestrator chain of a session, read from the claims that carry parent links. */
export function ancestorsFromHolders(
  executionId: string | null,
  holders: readonly PathHolder[]
): string[] {
  const parentOf = new Map<string, string>()
  for (const holder of holders)
    if (holder.executionId && holder.parentExecutionId)
      parentOf.set(holder.executionId, holder.parentExecutionId)
  const chain: string[] = []
  let next = executionId ? parentOf.get(executionId) : undefined
  for (let depth = 0; next && depth < 10 && !chain.includes(next); depth += 1) {
    chain.push(next)
    next = parentOf.get(next)
  }
  return chain
}
