import 'server-only'

import { createProjectsServiceClient } from '@876/projects/service'

import { getAuthSession, isSignedSession } from '@/lib/auth/session'
import { getServiceCredential } from '@/lib/clients/credential'

function serviceBaseUrl(): string {
  return (
    process.env.PROJECTS_API_URL?.trim() ||
    process.env.NEXT_PUBLIC_PROJECTS_API_URL?.trim() ||
    'http://localhost:4030'
  )
}

/**
 * A service client that forwards the caller's resolved role keys in
 * `x-app-role-keys`. The keys come from the server-resolved access context —
 * never from request bodies, query strings, or browser headers.
 */
export function serviceWithRoleKeys(roleKeys: readonly string[], options: { attestPerson?: boolean } = {}) {
  const headerValue = roleKeys
    .map((key) => key.trim())
    .filter((key) => key !== '')
    .join(',')
  const baseFetch: typeof fetch = globalThis.fetch.bind(globalThis)
  const fetchWithRoles: typeof fetch = async (input, init) => {
    const headers = new Headers(init?.headers)
    headers.set('x-app-role-keys', headerValue)
    if (options.attestPerson) {
      const session = await getAuthSession()
      const token = isSignedSession(session) ? session.accessToken : null
      if (!token) return Response.json({
        data: null,
        error: { code: 'projects/unauthorized', message: 'Sign in again to load workspace records.' },
      }, { status: 401 })
      headers.set('x-actor-session-token', token)
    }
    return baseFetch(input, { ...init, headers })
  }
  return createProjectsServiceClient({
    baseUrl: serviceBaseUrl(),
    credential: getServiceCredential(),
    fetch: fetchWithRoles,
  })
}
