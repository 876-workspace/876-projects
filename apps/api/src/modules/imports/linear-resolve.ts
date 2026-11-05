import { z } from 'zod'
import * as workStructure from '../work-structure/index.js'
import { coreTeamGet } from '../../platform/team-identity.js'
import { isWorkspaceMember } from '../../platform/workspace-membership.js'

const searchUser = z.object({
  id: z.string(),
  email: z.string(),
  email_verified: z.boolean().optional(),
  banned: z.boolean().optional(),
  deleted_at: z.number().nullable().optional(),
})

export type LinearPersonLookup = (
  organizationId: string,
  email: string
) => Promise<string | null>

/**
 * Resolves a person by verified Core email, and only when they are an active
 * member of the organization. A user is never created and a display name is
 * never matched.
 */
export const resolveVerifiedUserByEmail: LinearPersonLookup = async (
  organizationId,
  email
) => {
  const wanted = email.trim().toLowerCase()
  if (!wanted.includes('@')) return null
  try {
    const payload = await coreTeamGet(
      `/users/search?query=${encodeURIComponent(wanted)}&limit=10`,
      organizationId
    )
    const parsed = z
      .union([searchUser.array(), z.object({ data: searchUser.array() })])
      .safeParse(payload)
    if (!parsed.success) return null
    const users = Array.isArray(parsed.data) ? parsed.data : parsed.data.data
    const matches = users.filter(
      (user) =>
        user.email.trim().toLowerCase() === wanted &&
        user.email_verified === true &&
        !user.banned &&
        !user.deleted_at
    )
    if (matches.length !== 1) return null
    const userId = matches[0]!.id
    return (await isWorkspaceMember(organizationId, userId)) ? userId : null
  } catch {
    return null
  }
}

const CATEGORY_PATTERNS: Array<[string, RegExp]> = [
  ['canceled', /cancel|duplicate|won'?t|obsolete/i],
  ['completed', /done|complete|closed|shipped|resolved|released/i],
  ['started', /progress|review|started|doing|testing|active/i],
  ['backlog', /backlog|triage|icebox/i],
  ['unstarted', /todo|to-do|to do|unstarted|ready|planned|open/i],
]

export function linearStateCategory(name: string): string | null {
  for (const [category, pattern] of CATEGORY_PATTERNS)
    if (pattern.test(name)) return category
  return null
}

/**
 * State names first (name or key), then the state type, within the issue's Team
 * states (Team-owned when customized, else tenant defaults).
 */
export async function resolveLinearWorkflowState(
  tenantId: string,
  stateName: string,
  teamId?: string | null
): Promise<{ key: string; matchedBy: 'name' | 'type' } | null> {
  const states = await workStructure.listEffectiveWorkflowStates(
    tenantId,
    teamId
  )
  const wanted = stateName.trim().toLowerCase()
  const byName = states.find(
    (state) =>
      state.name.toLowerCase() === wanted ||
      state.key.toLowerCase() === wanted.replaceAll(/\s+/g, '-')
  )
  if (byName) return { key: byName.key, matchedBy: 'name' }
  const category = linearStateCategory(stateName)
  const byType = category
    ? states.find((state) => state.category === category)
    : undefined
  return byType ? { key: byType.key, matchedBy: 'type' } : null
}
