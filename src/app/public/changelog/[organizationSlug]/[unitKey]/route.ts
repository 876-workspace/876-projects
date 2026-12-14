import 'server-only'

import { projectsApiUrl } from '@/lib/configuration'

type Context = {
  params: Promise<{ organizationSlug: string; unitKey: string }>
}

export async function GET(request: Request, { params }: Context) {
  const { organizationSlug, unitKey } = await params
  const incomingUrl = new URL(request.url)
  const upstreamUrl = new URL(
    `${projectsApiUrl()}/public/changelog/${encodeURIComponent(
      decodeURIComponent(organizationSlug)
    )}/${encodeURIComponent(decodeURIComponent(unitKey))}`
  )
  const limit = incomingUrl.searchParams.get('limit')
  if (limit) upstreamUrl.searchParams.set('limit', limit)

  const upstream = await fetch(upstreamUrl, {
    method: 'GET',
    cache: 'no-store',
  })
  const body = await upstream.text()
  const contentType =
    upstream.headers.get('content-type') ?? 'application/json; charset=utf-8'

  return new Response(body, {
    status: upstream.status,
    headers: { 'Content-Type': contentType, 'Cache-Control': 'no-store' },
  })
}
