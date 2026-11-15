import 'server-only'

import {
  publicChangelogSchema,
  type PublicChangelog,
} from '@876/projects/contracts'
import { projectsApiUrl } from '@/lib/configuration'

export async function fetchPublicChangelog(
  organizationSlug: string,
  unitKey: string
): Promise<PublicChangelog | null> {
  const url = `${projectsApiUrl()}/public/changelog/${encodeURIComponent(
    organizationSlug
  )}/${encodeURIComponent(unitKey)}`

  const response = await fetch(url, {
    method: 'GET',
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  })

  if (response.status === 404) return null
  if (!response.ok) {
    throw new Error(`Public changelog fetch failed (${response.status}).`)
  }

  const json = (await response.json().catch(() => null)) as {
    data?: unknown
  } | null
  const parsed = publicChangelogSchema.safeParse(json?.data)
  if (!parsed.success) {
    throw new Error('Public changelog payload did not match expected schema.')
  }
  return parsed.data
}
