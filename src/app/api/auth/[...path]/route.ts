import { fetchProjectsAuth } from '@/lib/clients/projects-auth'
import { apiJson } from '@876/projects/shared/core/api'
import { AUTH_PENDING_HEADER } from '@876/projects/auth'
import {
  buildSafeBridgePath,
  copyBridgeResponse,
} from '@876/projects/shared/core/fetch/bridge'
import {
  extractRequestContext,
  requestContextHeaders,
} from '@876/projects/shared/core/request-context/index'
import type { NextRequest } from 'next/server'

import { getRequestOrigin } from '@/lib/auth/request-origin'
import { setsSessionCookie } from '@/lib/auth/callback-session'
import {
  applyPendingState,
  challengeOf,
  PENDING_COOKIE,
} from '@/lib/auth/pending-state'
import { isLocalIdentity, projectsServiceKey } from '@/lib/configuration'
import { POST as localAuthPost } from '@/app/api/local/auth/[...path]/route'

export const runtime = 'nodejs'

type RouteContext = { params: Promise<{ path: string[] }> }

export async function GET(request: NextRequest, context: RouteContext) {
  if (isLocalIdentity())
    return apiJson({ error: 'Not found.' }, { status: 404 })
  return proxyAuthRequest(request, context)
}

export async function POST(request: NextRequest, context: RouteContext) {
  if (isLocalIdentity()) return localAuthPost(request, context)
  return proxyAuthRequest(request, context)
}

async function proxyAuthRequest(
  request: NextRequest,
  context: RouteContext
): Promise<Response> {
  const { path } = await context.params
  const authPath = buildSafeBridgePath('/auth', path)
  if (!authPath) return apiJson({ error: 'Not found.' }, { status: 404 })

  const headers = new Headers()
  const contentType = request.headers.get('content-type')
  const cookie = request.headers.get('cookie')
  const requestId = request.headers.get('x-request-id')
  const pending = request.cookies.get(PENDING_COOKIE)?.value

  if (contentType) headers.set('content-type', contentType)
  if (cookie) headers.set('cookie', cookie)
  if (requestId) headers.set('x-request-id', requestId)
  if (pending) headers.set(AUTH_PENDING_HEADER, pending)
  for (const [key, value] of Object.entries(
    requestContextHeaders(extractRequestContext(request))
  )) {
    headers.set(key, value)
  }
  headers.set('x-876-origin', getRequestOrigin(request))
  const apiKey = projectsServiceKey()
  if (apiKey) headers.set('X-876-API-Key', apiKey)

  const body =
    request.method === 'GET' || request.method === 'HEAD'
      ? undefined
      : await request.text()

  const apiResponse = await fetchProjectsAuth(authPath, {
    method: request.method,
    headers,
    body,
    search: request.nextUrl.search,
  })

  const challenge = apiResponse.headers.has(AUTH_PENDING_HEADER)
    ? await challengeOf(apiResponse)
    : null
  const response = copyBridgeResponse(apiResponse)
  applyPendingState({
    upstream: apiResponse,
    challenge,
    response,
    clear:
      Boolean(pending) &&
      apiResponse.ok &&
      (authPath === '/auth/logout' || setsSessionCookie(apiResponse)),
  })
  return response
}
