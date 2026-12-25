import 'server-only'

import { workspaceUrlKeySchema } from '@876/projects/contracts'
import { getProjectsContextResult } from '@/lib/auth/context'
import { signInPath } from '@/lib/auth/reauth'
import { projects } from '@/lib/clients/projects'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function go(location: string) {
  // Temporary, non-cacheable redirects avoid stale redirect chains if a key
  // is renamed more than once (including restoring an old key).
  return new Response(null, {
    status: 307,
    headers: { location, 'cache-control': 'private, no-store' },
  })
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ key: string }> }
) {
  const { key } = await params
  const requested = workspaceUrlKeySchema.safeParse(key)
  if (!requested.success) return new Response(null, { status: 404 })
  const result = await getProjectsContextResult()
  if (result.status === 'signed-out')
    return go(signInPath(result.rejected, { returnTo: `/w/${requested.data}` }))
  if (result.status === 'unavailable') return go('/unavailable')
  if (result.status !== 'ok') return new Response(null, { status: 404 })
  if (
    result.context.accessStatus !== 'active' &&
    result.context.accessStatus !== 'trialing'
  )
    return new Response(null, { status: 404 })
  const resolved = await projects.tenants.resolveWorkspaceLink(
    result.context.orgId,
    requested.data
  )
  if (resolved.error) {
    if (
      resolved.error.code === 'projects/not-found' ||
      resolved.error.code === 'projects/forbidden'
    )
      return new Response(null, {
        status: 404,
        headers: { 'cache-control': 'private, no-store' },
      })
    return go('/unavailable')
  }
  const canonical = workspaceUrlKeySchema.safeParse(resolved.data?.canonicalKey)
  if (!canonical.success) return new Response(null, { status: 404 })
  return go(canonical.data === key ? '/' : `/w/${canonical.data}`)
}
