import { redirect } from 'next/navigation'
import { resolveHostedRedirect } from './extension-registry'
import { hostedSlots } from './hosted-slots'

type SearchParams = Record<string, string | string[] | undefined>

/**
 * Redirects a legacy Community URL to its hosted `/x/` page when a registered
 * extension page declares it (see `HostedPage.redirects`). A no-op otherwise,
 * so Community-only builds keep their routes. Call at the top of the legacy
 * route, before any access check, and keep the query string.
 */
export function redirectToHostedPage(
  from: string,
  options: { projectId?: string; searchParams?: SearchParams } = {}
): void {
  const target = resolveHostedRedirect(
    hostedSlots.pages,
    from,
    options.projectId
  )
  if (!target) return
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(options.searchParams ?? {}))
    for (const item of Array.isArray(value) ? value : value ? [value] : [])
      query.append(key, item)
  const suffix = query.size ? `?${query}` : ''
  redirect(`${target}${suffix}`)
}
