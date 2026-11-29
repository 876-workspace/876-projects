export type IdentityClassification =
  | 'Core Membership ID'
  | 'Core User ID'
  | 'Synthetic principal'
  | 'Automation principal'
  | 'Unknown'
  | 'Unresolvable'
export type AuditMembership = { id: string; userId: string; status: string }
export type IdentityDirectory = {
  memberships: readonly AuditMembership[]
  // Explicit inventories, never guessed from ID prefixes.
  syntheticPrincipals?: readonly string[]
  automationPrincipals?: readonly string[]
  knownUserIds?: readonly string[]
}
export type IdentityResolution = {
  classification: IdentityClassification
  membershipId: string | null
}
export function resolveHistoricalIdentity(
  value: string,
  directory: IdentityDirectory
): IdentityResolution {
  const member = directory.memberships.filter((m) => m.id === value)
  const users = directory.memberships.filter((m) => m.userId === value)
  // Colliding namespaces and duplicate organization participation require review.
  if (
    member.length === 1 &&
    (!users.length || users.every((m) => m.id === member[0].id))
  )
    return { classification: 'Core Membership ID', membershipId: member[0].id }
  if (!member.length && users.length === 1)
    return { classification: 'Core User ID', membershipId: users[0].id }
  if (member.length || users.length)
    return { classification: 'Unknown', membershipId: null }
  if (directory.automationPrincipals?.includes(value))
    return { classification: 'Automation principal', membershipId: null }
  if (directory.syntheticPrincipals?.includes(value))
    return { classification: 'Synthetic principal', membershipId: null }
  if (directory.knownUserIds?.includes(value))
    return { classification: 'Core User ID', membershipId: null }
  return { classification: 'Unresolvable', membershipId: null }
}
export function summarizeIdentityField(input: {
  table: string
  field: string
  values: readonly { value: string; count: number }[]
  directory: IdentityDirectory
}) {
  const counts: Record<IdentityClassification, number> = {
    'Core Membership ID': 0,
    'Core User ID': 0,
    'Synthetic principal': 0,
    'Automation principal': 0,
    Unknown: 0,
    Unresolvable: 0,
  }
  let membershipResolvableCount = 0
  const samples: string[] = []
  for (const { value, count } of input.values) {
    const resolved = resolveHistoricalIdentity(value, input.directory)
    counts[resolved.classification] += count
    if (resolved.membershipId) membershipResolvableCount += count
    else if (
      samples.length < 10 &&
      !['Synthetic principal', 'Automation principal'].includes(
        resolved.classification
      )
    )
      samples.push(value)
  }
  return {
    table: input.table,
    field: input.field,
    rowCount: input.values.reduce((sum, row) => sum + row.count, 0),
    membershipResolvableCount,
    membershipIdCount: counts['Core Membership ID'],
    userOnlyCount: counts['Core User ID'],
    syntheticCount: counts['Synthetic principal'],
    automationCount: counts['Automation principal'],
    unknownCount: counts.Unknown,
    unresolvedCount: counts.Unresolvable,
    sampleUnresolvedValues: samples,
  }
}
