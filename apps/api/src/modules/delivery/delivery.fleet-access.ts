/**
 * Who may see a machine, an account and its usage.
 *
 * `userId: null` is a service credential acting for no person (operators, the
 * daemon's organization key); it sees every record in the tenant.
 *
 * Modes:
 * - `'fleet'` (default): a named user sees what they own, what is shared with
 *   the organization, and unowned organization records (`ownerUserId: null`,
 *   such as daemons enrolled with an organization API key). Only a private
 *   record owned by another user is hidden from them.
 * - `'board'`: a named user sees every record belonging to their organization,
 *   including another member's private machines (which callers redact via
 *   `redactPrivateMachine`).
 *
 * When both viewer and record supply `organizationId`, cross-organization
 * access is always denied in every mode.
 */
export type FleetAccessMode = 'fleet' | 'board'

export type FleetViewer = {
  userId: string | null
  organizationId?: string | null
}

export type FleetAccessRecord = {
  ownerUserId: string | null
  visibility: string
  organizationId?: string | null
}

export const SERVICE_VIEWER: FleetViewer = { userId: null }

export function canSee(
  viewer: FleetViewer | undefined,
  record: FleetAccessRecord,
  mode: FleetAccessMode = 'fleet'
): boolean {
  if (
    viewer?.organizationId &&
    record.organizationId &&
    viewer.organizationId !== record.organizationId
  ) {
    return false
  }
  if (!viewer || viewer.userId === null) return true
  if (mode === 'board') return true
  if (record.visibility === 'organization') return true
  if (record.ownerUserId === null) return true
  return record.ownerUserId === viewer.userId
}

/**
 * Who may see what was paid, and the share of a plan: the account's owner and
 * organization administrators. Unlike `canSee`, an account that is shared with
 * the organization does not show its payments to every member.
 */
export type UsageMoneyViewer = {
  /** An organization administrator, or a service that acts for no person. */
  all: boolean
  userId: string | null
}

export const NO_MONEY_VIEWER: UsageMoneyViewer = { all: false, userId: null }

export function canSeeMoney(
  viewer: UsageMoneyViewer,
  account: { ownerUserId: string | null }
): boolean {
  return (
    viewer.all ||
    (account.ownerUserId !== null && account.ownerUserId === viewer.userId)
  )
}

export type RedactedPrivateMachine = {
  machineId: string
  label: 'Private machine'
  private: true
  runningCount: number
}

const RUNNING_REQUEST_STATES = new Set([
  'reserved',
  'starting',
  'running',
  'recovering',
])

export type RedactableMachine = (
  | { machineId: string; id?: string }
  | { id: string; machineId?: string }
) & {
  runningCount?: number
  requests?: readonly { state: string }[]
  agents?: readonly unknown[]
}

/**
 * Redacts another member's private machine for board views, exposing only its
 * identifier, generic label, privacy marker, and active running count.
 */
export function redactPrivateMachine(
  machine: RedactableMachine
): RedactedPrivateMachine {
  // The union guarantees one of the two is set.
  const machineId = (machine.machineId ?? machine.id) as string
  const runningCount =
    typeof machine.runningCount === 'number'
      ? machine.runningCount
      : Array.isArray(machine.requests)
        ? machine.requests.filter((request) =>
            RUNNING_REQUEST_STATES.has(request.state)
          ).length
        : Array.isArray(machine.agents)
          ? machine.agents.length
          : 0
  return {
    machineId,
    label: 'Private machine',
    private: true,
    runningCount,
  }
}

/**
 * Account refs hidden from the viewer: private accounts owned by another user.
 * Unowned accounts, organization accounts, and limit snapshots whose accountRef
 * has no Account row yet remain visible to organization members.
 */
export function hiddenAccountRefs(
  viewer: FleetViewer | undefined,
  accounts: {
    accountRef: string
    ownerUserId: string | null
    visibility: string
    organizationId?: string | null
  }[]
): Set<string> {
  if (!viewer || viewer.userId === null) return new Set()
  return new Set(
    accounts.filter((a) => !canSee(viewer, a, 'fleet')).map((a) => a.accountRef)
  )
}
