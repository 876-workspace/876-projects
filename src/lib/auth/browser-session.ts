import 'server-only'

import { cache } from 'react'
import { z } from 'zod'
import { sendClientRequest } from '@876/projects/shared/core/client/index'
import { projectsApiUrl } from '@/lib/configuration'
import type { Signed876Session } from '@/types/auth'
import {
  cookieCacheKey,
  readSharedSession,
  writeSharedSession,
} from './shared-session-cache'

/** A session answer is shared across isolates for 30 s; sign-out waits at most that long. */
export const SHARED_SESSION_TTL_MS = 30_000

const browserSessionSchema = z.object({
  data: z.object({
    user: z.object({
      id: z.string().min(1),
      email: z.string(),
      accountType: z.string().optional(),
      orgId: z.string().nullable(),
      firstName: z.string().nullable().optional(),
      lastName: z.string().nullable().optional(),
      avatar: z.string().nullable(),
    }),
    accessToken: z.string().optional(),
  }),
})

/**
 * Resolves a hosted browser session through the Projects API's server-facing
 * identity contract (`GET /identity/session`). The web app never decodes the
 * hosted cookie: it forwards the browser's cookies and the selected identity
 * provider decides. Only a rejection signs the user out; an outage stays an
 * outage. `cache()` dedupes within one render; a successful answer is also
 * kept 30 s in the shared cache, keyed by a hash of the cookie header.
 */
export const resolveBrowserSession = cache(
  async (cookieHeader: string): Promise<Signed876Session | null> => {
    if (!cookieHeader) return null
    const key = cookieCacheKey(cookieHeader)
    const shared = await readSharedSession<Signed876Session>(key)
    if (shared) return shared
    const result = await sendClientRequest(
      { baseUrl: projectsApiUrl(), fetch: globalThis.fetch },
      {
        method: 'GET',
        path: '/identity/session',
        retry: false,
        signal: AbortSignal.timeout(10_000),
        headers: { cookie: cookieHeader },
      }
    )
    if (result.status === 401 || result.status === 403) return null
    if (!result.ok) throw new Error('Projects identity is unavailable.')
    const session = browserSessionSchema.parse(result.payload).data
    await writeSharedSession(key, session, SHARED_SESSION_TTL_MS)
    return session
  }
)

/** Serialises request cookies into a Cookie header. */
export function cookieHeaderOf(
  cookies: Iterable<{ name: string; value: string }>
): string {
  return Array.from(
    cookies,
    ({ name, value }) => `${name}=${encodeURIComponent(value)}`
  ).join('; ')
}
