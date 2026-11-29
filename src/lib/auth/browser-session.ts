import 'server-only'

import { cache } from 'react'
import { z } from 'zod'
import { sendClientRequest } from '@876/projects/shared/core/client/index'
import { projectsApiUrl } from '@/lib/configuration'
import type { Signed876Session } from '@/types/auth'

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
 * outage.
 */
export const resolveBrowserSession = cache(
  async (cookieHeader: string): Promise<Signed876Session | null> => {
    if (!cookieHeader) return null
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
    return browserSessionSchema.parse(result.payload).data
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
