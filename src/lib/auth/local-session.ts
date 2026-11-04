import 'server-only'

import { cache } from 'react'
import { z } from 'zod'
import { sendClientRequest } from '@876/projects/shared/core/client/index'
import { projectsApiUrl } from '@/lib/configuration'

export const LOCAL_SESSION_COOKIE = 'projects-local-session'

const localSessionSchema = z.object({
  data: z.object({
    user: z.object({
      id: z.string().min(1),
      email: z.email(),
      firstName: z.string().nullable(),
      lastName: z.string().nullable(),
      avatar: z.string().nullable(),
    }),
    organization: z.object({
      id: z.string().min(1),
      name: z.string(),
      slug: z.string().nullable(),
      role: z.string(),
    }),
  }),
})

/** Only credential rejection signs a user out; an API outage remains an outage. */
export const getLocalSession = cache(async (token: string) => {
  const result = await localAuthRequest('GET', '/local/auth/session', token)
  if (result.status === 401 || result.status === 403) return null
  if (!result.ok) throw new Error('Projects identity is unavailable.')
  return localSessionSchema.parse(result.payload).data
})

export function localAuthRequest(
  method: 'GET' | 'POST',
  path: string,
  token?: string,
  body?: unknown
) {
  return sendClientRequest(
    { baseUrl: projectsApiUrl(), fetch: globalThis.fetch },
    {
      method,
      path,
      body,
      retry: false,
      signal: AbortSignal.timeout(10_000),
      headers: token ? { authorization: `Bearer ${token}` } : undefined,
    }
  )
}
