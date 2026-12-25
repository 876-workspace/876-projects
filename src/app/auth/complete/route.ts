import {
  AUTH_RETURN_TO_PARAM,
  resolveRelativeReturnTo,
} from '@876/projects/shared/core/auth/return-to'
import { redirect } from 'next/navigation'
import type { NextRequest } from 'next/server'

import { preferredHomeHref } from '@/lib/personalization/home-destination'
import { getProjectsContextResult } from '@/lib/auth/context'
import { signInPath } from '@/lib/auth/reauth'
import { getAuthSession, isSignedSession } from '@/lib/auth/session'

export const runtime = 'nodejs'

export async function GET(request: NextRequest) {
  const returnTo = resolveRelativeReturnTo(
    request.nextUrl.searchParams.get(AUTH_RETURN_TO_PARAM),
    '/'
  )

  const session = await getAuthSession()
  if (!isSignedSession(session))
    redirect(`/login?${AUTH_RETURN_TO_PARAM}=${encodeURIComponent(returnTo)}`)

  const result = await getProjectsContextResult()
  if (result.status === 'signed-out')
    redirect(signInPath(result.rejected, { [AUTH_RETURN_TO_PARAM]: returnTo }))
  if (result.status === 'unavailable') redirect('/unavailable')
  if (result.status === 'no-organization') redirect('/onboarding')

  if (
    result.context.accessStatus === 'active' ||
    result.context.accessStatus === 'trialing'
  )
    redirect(returnTo === '/' ? await preferredHomeHref(result.context) : returnTo)

  if (
    result.context.accessStatus !== 'blocked' &&
    (result.context.role === 'super-admin' || result.context.role === 'admin')
  )
    redirect('/onboarding')

  redirect('/no-access')
}
