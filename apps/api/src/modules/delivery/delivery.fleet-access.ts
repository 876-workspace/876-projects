/**
 * Who may see a machine, an account and its usage (D02, D03, D05).
 * `userId: null` is a service credential acting for no person (operators, the
 * daemon's organization key); it keeps the unfiltered view it always had.
 * A named user sees what they own and what is shared with the organization.
 * A record with no owner and `private` visibility is visible to nobody but a
 * service credential until an owner is set.
 */
export type FleetViewer = { userId: string | null }

export const SERVICE_VIEWER: FleetViewer = { userId: null }

export function canSee(
  viewer: FleetViewer | undefined,
  record: { ownerUserId: string | null; visibility: string }
): boolean {
  if (!viewer || viewer.userId === null) return true
  if (record.visibility === 'organization') return true
  return record.ownerUserId === viewer.userId
}

/** Account refs the viewer may see; an unknown ref (no Account row) is private. */
export function visibleAccountRefs(
  viewer: FleetViewer | undefined,
  accounts: { accountRef: string; ownerUserId: string | null; visibility: string }[]
): Set<string> | null {
  if (!viewer || viewer.userId === null) return null
  return new Set(
    accounts.filter((a) => canSee(viewer, a)).map((a) => a.accountRef)
  )
}
