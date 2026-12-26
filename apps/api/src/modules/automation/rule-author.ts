import { organizationModules } from '../../http/module-access.js'
import { SessionIdentityUnavailable } from '../../platform/identity-unavailable.js'
import { loadCoreTeamPeople } from '../../platform/team-identity.js'
import { evaluateLauncherProjectCeiling } from '../software/project-access.js'

const REFUSALS = [
  'automation/rule-author-missing',
  'automation/rule-author-not-allowed',
  'automation/calendar-off',
] as const

export type RuleAuthorRefusal = (typeof REFUSALS)[number]

/** True for a refusal that stays until a person changes something. */
export function isRuleAuthorRefusal(code: string | null): boolean {
  return (REFUSALS as readonly string[]).includes(code ?? '')
}

/**
 * Why a rule may not create an event in this project as the person who last
 * saved it, or null when it may. It asks what creating an event by hand asks:
 * the calendar module, `projects.edit`, and write access to the project as an
 * active member. There is no session, so the person is read from the directory.
 * Throws when identity or modules cannot be read.
 */
export async function ruleAuthorRefusal(input: {
  organizationId: string
  tenantId: string
  projectId: string
  userId: string | null
}): Promise<RuleAuthorRefusal | null> {
  const { organizationId, tenantId, projectId, userId } = input
  if (!userId) return 'automation/rule-author-missing'
  const modules = await organizationModules(organizationId)
  if (!modules) throw new SessionIdentityUnavailable()
  if (!modules.includes('calendar')) return 'automation/calendar-off'
  const person = (await loadCoreTeamPeople(organizationId)).find(
    (row) => row.userId === userId
  )
  if (!person?.permissions.includes('projects.edit'))
    return 'automation/rule-author-not-allowed'
  const access = await evaluateLauncherProjectCeiling(
    organizationId,
    tenantId,
    projectId,
    { userId },
    'write'
  )
  return access.allowed ? null : 'automation/rule-author-not-allowed'
}
