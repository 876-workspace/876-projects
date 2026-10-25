import { z } from 'zod'
import { sendClientRequest } from '@876/core/client'
import { create876PlatformClient } from '@876/core/platform'
import type { HumanPrincipal, TeamFlag } from '@876/projects/teams'
import { getLogger } from './logger.js'
import { serviceCredential } from './service-credential.js'
import { SessionIdentityUnavailable } from './session-verifier.js'

const log = getLogger('team-identity')

const membership = z.object({
  id: z.string(),
  organization_id: z.string(),
  user_id: z.string(),
  role: z.string(),
  status: z.string(),
  // No Projects-local inference from org role, email, or assignment role.
  member_type: z.enum(['member', 'guest']).optional(),
})
const assignment = z.object({
  membership_id: z.string(),
  organization_id: z.string(),
  user_id: z.string(),
  app_slug: z.string(),
  status: z.string(),
  assigned: z.boolean(),
  entitled: z.boolean(),
  revoked_at: z.number().nullable(),
  effective_permissions: z.array(z.string()),
})
const pageSchema = <T extends z.ZodType>(item: T) =>
  z.object({ data: z.array(item), has_more: z.boolean() })
export type CoreTeamPerson = {
  membershipId: string
  userId: string
  organizationRole: string
  status: string
  memberType: 'member' | 'guest' | 'unknown'
  projectsAccess: boolean
  permissions: string[]
}

/** A deliberately read-only Core adapter; there is no assignment-write capability here. */
export async function coreTeamGet(
  path: string,
  organizationId: string
): Promise<unknown> {
  const auth = await serviceCredential().headersFor('core', { organizationId })
  if (auth.error || !process.env.API_URL) throw new SessionIdentityUnavailable()
  const result = await sendClientRequest(
    {
      baseUrl: process.env.API_URL.replace(/\/$/, ''),
      fetch: (url, init) =>
        fetch(url, { ...init, signal: AbortSignal.timeout(10_000) }),
    },
    { method: 'GET', path, headers: auth.data }
  )
  if (!result.ok || result.networkError) throw new SessionIdentityUnavailable()
  const envelope = z
    .object({ data: z.unknown(), error: z.null() })
    .safeParse(result.payload)
  if (!envelope.success)
    throw new SessionIdentityUnavailable('Invalid Core response.')
  return envelope.data.data
}

async function allPages<T extends z.ZodType>(
  organizationId: string,
  path: string,
  schema: T
): Promise<z.infer<T>[]> {
  const items: z.infer<T>[] = []
  const seen = new Set<string>()
  let cursor: string | undefined
  for (;;) {
    const suffix = `${path.includes('?') ? '&' : '?'}limit=100${cursor ? `&starting_after=${encodeURIComponent(cursor)}` : ''}`
    const parsed = pageSchema(schema).safeParse(
      await coreTeamGet(path + suffix, organizationId)
    )
    if (!parsed.success)
      throw new SessionIdentityUnavailable('Invalid Core directory page.')
    items.push(...parsed.data.data)
    if (!parsed.data.has_more) return items
    const last = parsed.data.data.at(-1) as { id?: unknown } | undefined
    if (typeof last?.id !== 'string' || seen.has(last.id))
      throw new SessionIdentityUnavailable('Incomplete Core directory.')
    cursor = last.id
    seen.add(cursor)
  }
}

export async function loadCoreTeamPeople(
  organizationId: string
): Promise<CoreTeamPerson[]> {
  const [memberships, assignments] = await Promise.all([
    allPages(
      organizationId,
      `/memberships?organization_id=${encodeURIComponent(organizationId)}`,
      membership
    ),
    allPages(
      organizationId,
      `/organizations/${encodeURIComponent(organizationId)}/app-memberships?app_slug=876-projects&include_revoked=true`,
      assignment.extend({ id: z.string() })
    ),
  ])
  if (
    memberships.some((m) => m.organization_id !== organizationId) ||
    assignments.some((a) => a.organization_id !== organizationId)
  )
    throw new SessionIdentityUnavailable(
      'Core returned a different organization.'
    )
  if (new Set(memberships.map((m) => m.id)).size !== memberships.length)
    throw new SessionIdentityUnavailable('Duplicate Core membership.')
  return memberships.map((m) => {
    const active = assignments.filter(
      (a) =>
        a.membership_id === m.id &&
        a.user_id === m.user_id &&
        a.app_slug === '876-projects' &&
        a.status === 'active' &&
        a.assigned &&
        a.entitled &&
        a.revoked_at === null
    )
    // Ambiguous assignments must be resolved by Core, never unioned by Projects.
    if (active.length > 1)
      throw new SessionIdentityUnavailable('Ambiguous Core app assignment.')
    return {
      membershipId: m.id,
      userId: m.user_id,
      organizationRole: m.role,
      status: m.status,
      memberType: m.member_type ?? 'unknown',
      projectsAccess: m.status === 'active' && active.length === 1,
      permissions: active[0]?.effective_permissions ?? [],
    }
  })
}
export function teamPrincipal(
  tenantId: string,
  person: CoreTeamPerson
): HumanPrincipal {
  return {
    kind: 'human',
    tenantId,
    membershipId: person.membershipId,
    activeMembership: person.status === 'active',
    activeAppAssignment: person.projectsAccess,
    memberType: person.memberType,
    permissions: person.permissions,
  }
}
const FLAG_CACHE_TTL_MS = 30_000
// Core denies an unscoped key with api-key codes before reaching the handler.
const FLAG_DENIAL_CODES = new Set([
  'auth/forbidden',
  'api-key/insufficient-scope',
  'api-key/boundary-denied',
])
const flagCache = new Map<string, { flags: Set<TeamFlag>; expiresAt: number }>()

/** Cache evaluations and forbidden fallbacks for 30s; other Core failures fail closed. */
export async function resolveTeamFlags(
  organizationId: string
): Promise<Set<TeamFlag>> {
  const cached = flagCache.get(organizationId)
  if (cached && cached.expiresAt > Date.now()) return new Set(cached.flags)
  const flags = await evaluateTeamFlags(organizationId)
  flagCache.set(organizationId, {
    flags,
    expiresAt: Date.now() + FLAG_CACHE_TTL_MS,
  })
  return new Set(flags)
}

export function clearTeamFlagCache() {
  flagCache.clear()
}

async function evaluateTeamFlags(
  organizationId: string
): Promise<Set<TeamFlag>> {
  const core = create876PlatformClient({
    baseUrl: process.env.API_URL,
    credential: serviceCredential(),
    fetch: (url, init) =>
      fetch(url, { ...init, signal: AbortSignal.timeout(10_000) }),
  })
  const result = await core.features.evaluate({
    organizationId,
    appSlug: '876-projects',
    includeGlobal: false,
  })
  if (result.error) {
    // The platform client exposes Core's code/message, without the HTTP status.
    if (FLAG_DENIAL_CODES.has(result.error.code)) {
      log.warn(
        { organizationId, code: result.error.code },
        'teams.flags.forbidden'
      )
      return new Set()
    }
    throw new SessionIdentityUnavailable()
  }
  return new Set(
    result.data.data
      .filter((feature) => feature.enabled)
      .map((feature) => feature.slug as TeamFlag)
  )
}

/** Used only by the identity audit to distinguish a global User with no org Membership. */
export async function probeCoreUserIds(
  values: readonly string[]
): Promise<string[]> {
  const core = create876PlatformClient({
    baseUrl: process.env.API_URL,
    credential: serviceCredential(),
    fetch: (url, init) =>
      fetch(url, { ...init, signal: AbortSignal.timeout(10_000) }),
  })
  const known: string[] = []
  for (let offset = 0; offset < values.length; offset += 8) {
    const batch = await Promise.all(
      values.slice(offset, offset + 8).map(async (value) => {
        const result = await core.users.retrieve({ id: value })
        if (result.error) {
          if (result.error.code === 'user/not-found') return null
          throw new SessionIdentityUnavailable(
            'Core User resolution is unavailable; identity audit is incomplete.'
          )
        }
        if (result.data.id !== value)
          throw new SessionIdentityUnavailable('Core User identity mismatch.')
        return value
      })
    )
    known.push(...batch.filter((value): value is string => value !== null))
  }
  return known
}
