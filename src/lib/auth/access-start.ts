import 'server-only'

import type { AccessStart } from '@876/projects/host-contracts/access'
import { cookies, headers } from 'next/headers'

import { getHostServices } from '@/lib/clients/host'
import { timed } from '@/lib/performance/server-timing'
import { PROJECTS_APP_SLUG } from '@/lib/projects-app'
import { oncePerRequest } from '@/lib/request-scope'

import { ACTIVE_ORGANIZATION_COOKIE } from './active-organization-cookie.js'
import { getAuthSession, isSignedSession } from './session.js'

export type AccessStartResult =
  { data: AccessStart; error: null } | { data: null; error: { code: string } }

/**
 * The one access read of a request: who the person is, where they belong, and
 * what they may do in the chosen organization. The session, context,
 * permission and Team actor helpers all answer from it. It is never kept for
 * another request.
 */
export const getAccessStart = oncePerRequest(
  async (): Promise<AccessStartResult> => {
    const session = await getAuthSession()
    if (!isSignedSession(session) || !session.accessToken)
      return { data: null, error: { code: 'auth/no-session' } }

    const [cookieStore, headerStore] = await Promise.all([cookies(), headers()])
    const host = getHostServices({
      accessToken: session.accessToken,
      requestId: headerStore.get('x-request-id') ?? undefined,
    })
    return timed('access', () =>
      host.access.start({
        appSlug: PROJECTS_APP_SLUG,
        preferredOrganizationId:
          cookieStore.get(ACTIVE_ORGANIZATION_COOKIE)?.value || null,
      })
    )
  }
)
