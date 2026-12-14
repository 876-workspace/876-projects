import { recordDisplayName } from '@/lib/records/display-name'
/**
 * Person display names. Records reference people by user ID or by
 * organization membership ID; neither is ever shown. A reference that no
 * longer resolves (a removed member, a label lookup that failed) reads as
 * a person, not as an opaque identifier.
 */
export type PersonLabels = Readonly<Record<string, string>>

export const UNKNOWN_PERSON = 'Former member'

export function memberDisplayName(member: {
  first_name?: string | null
  last_name?: string | null
  email?: string | null
}): string {
  return (
    [member.first_name, member.last_name].filter(Boolean).join(' ') ||
    member.email ||
    'Unnamed member'
  )
}

/**
 * The display name for a person reference. `empty` is returned when there
 * is no reference at all (no lead, unassigned); an unresolvable reference
 * returns {@link UNKNOWN_PERSON}.
 */
export function personLabel(
  labels: PersonLabels,
  id: string | null | undefined,
  empty: string
): string {
  if (!id) return empty
  return recordDisplayName(
    Object.hasOwn(labels, id) ? labels[id] : null,
    UNKNOWN_PERSON,
    id
  )
}
