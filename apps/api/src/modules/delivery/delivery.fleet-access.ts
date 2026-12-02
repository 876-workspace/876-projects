/**
 * Who may see a machine, an account and its usage.
 * `userId: null` is a service credential acting for no person (operators, the
 * daemon's organization key); it sees every record in the tenant.
 * A named user sees what they own, what is shared with the organization, and
 * unowned organization records (`ownerUserId: null`, such as daemons enrolled
 * with an organization API key). Only a private record owned by another user
 * is hidden from them.
 */
export type FleetViewer = { userId: string | null }

export const SERVICE_VIEWER: FleetViewer = { userId: null }

export function canSee(
  viewer: FleetViewer | undefined,
  record: { ownerUserId: string | null; visibility: string }
): boolean {
  if (!viewer || viewer.userId === null) return true
  if (record.visibility === 'organization') return true
  if (record.ownerUserId === null) return true
  return record.ownerUserId === viewer.userId
}

/**
 * Account refs hidden from the viewer: private accounts owned by another user.
 * Unowned accounts, organization accounts, and limit snapshots whose accountRef
 * has no Account row yet remain visible to organization members.
 */
export function hiddenAccountRefs(
  viewer: FleetViewer | undefined,
  accounts: { accountRef: string; ownerUserId: string | null; visibility: string }[]
): Set<string> {
  if (!viewer || viewer.userId === null) return new Set()
  return new Set(
    accounts.filter((a) => !canSee(viewer, a)).map((a) => a.accountRef)
  )
}
