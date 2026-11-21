import {
  AUTH_CALLBACK_ERROR_PARAM,
  resolveAuthCallbackMessage,
} from '@876/projects/shared/core/auth/callback-error'
import { resolveRelativeReturnTo } from '@876/projects/shared/core/auth/return-to'
import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'

import {
  AUTH_STEP_PARAM,
  PENDING_COOKIE,
  PENDING_STEP_COOKIE,
  readPendingStep,
} from '@/lib/auth/pending-state'
import { REAUTH_PARAM } from '@/lib/auth/reauth'
import { isAccountUsable } from '@/lib/auth/account-validity'
import { getAuthSession, isSignedSession } from '@/lib/auth/session'

import { EmbeddedAuth } from './_components/embedded-auth.js'
import { Auth } from './_components/auth.js'

import { fetchAuthMethods, type AuthMethod } from '@876/projects/auth'
import { isLocalIdentity, projectsApiUrl } from '@/lib/configuration'

export const metadata: Metadata = {
  title: 'Sign in',
  robots: { index: false, follow: false },
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{
    returnTo?: string | string[]
    [REAUTH_PARAM]?: string
    return_to?: string
    [AUTH_CALLBACK_ERROR_PARAM]?: string | string[]
    [AUTH_STEP_PARAM]?: string | string[]
  }>
}) {
  const params = await searchParams
  const rawReturnTo = Array.isArray(params.returnTo)
    ? params.returnTo[0]
    : (params.returnTo ?? params.return_to)
  const returnTo = resolveRelativeReturnTo(rawReturnTo, '/')
  const authError = resolveAuthCallbackMessage(
    params[AUTH_CALLBACK_ERROR_PARAM]
  )
  const localIdentity = isLocalIdentity()
  const cookieStore =
    !localIdentity && params[AUTH_STEP_PARAM] ? await cookies() : null
  const challenge = cookieStore?.get(PENDING_COOKIE)?.value
    ? readPendingStep(cookieStore.get(PENDING_STEP_COOKIE)?.value)
    : null

  // A cookie whose session Core no longer accepts must not bounce the user away
  // from the form they need to replace it.
  const session =
    challenge || params[REAUTH_PARAM] ? null : await getAuthSession()
  if (
    session &&
    isSignedSession(session) &&
    (await isAccountUsable(session.user.id))
  )
    redirect(returnTo)

  // A failed discovery must not lock everyone out: password sign-in remains.
  const methods: AuthMethod[] = localIdentity
    ? await fetchAuthMethods({
        baseUrl: projectsApiUrl(),
        signal: AbortSignal.timeout(5_000),
      }).catch(() => [{ kind: 'password' } as const])
    : []

  return localIdentity ? (
    <Auth returnTo={returnTo} authError={authError} methods={methods} />
  ) : (
    <EmbeddedAuth
      returnTo={returnTo}
      authError={authError}
      challenge={challenge}
    />
  )
}
