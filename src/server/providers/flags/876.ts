import { create876PlatformClient } from '../core/platform/index.js'
import type { TeamFlag } from '@876/projects/teams'
import { serviceCredential } from '../../platform/service-credential.js'
import { SessionIdentityUnavailable } from '../../platform/session-verifier.js'
import type { FlagsProvider } from './types.js'
import { getLogger } from '../../platform/logger.js'

const log = getLogger('team-identity')
const FLAG_DENIAL_CODES = new Set([
  'auth/forbidden',
  'api-key/insufficient-scope',
  'api-key/boundary-denied',
])

const FLAG_CACHE_TTL_MS = 30_000
const flagCache = new Map<string, { flags: Set<TeamFlag>; expiresAt: number }>()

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

export async function evaluateTeamFlags(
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

export const flags876: FlagsProvider = { evaluateTeamFlags, resolveTeamFlags }
