import 'server-only'

import { SESSION_COOKIE_NAME } from '@876/projects/shared/core/auth/session-cookie'
import { cookies } from 'next/headers'

import { isLocalIdentity } from '@/lib/configuration'

import { LOCAL_SESSION_COOKIE } from './local-session.js'

/**
 * A hosted session cookie, or one part of a split one.
 *
 * The identity provider in the Projects API picks the name it reads
 * (`SESSION_COOKIE_NAME` there, with its own default), which the web app cannot
 * see. So any `…-session` cookie counts. A wrong yes costs one access check; a
 * wrong no would send a signed-in person to sign in again and again.
 */
function isHostedSessionCookie(name: string): boolean {
  const whole = name.replace(/\.\d+$/, '')
  return (
    whole === SESSION_COOKIE_NAME ||
    whole === process.env.SESSION_COOKIE_NAME?.trim() ||
    whole.endsWith('-session')
  )
}

/**
 * Whether the request carries anything that could be a session. It reads
 * cookies only: it says nothing about whether the session is still good, which
 * the access check that follows decides.
 */
export async function hasSessionCookie(): Promise<boolean> {
  const store = await cookies()
  if (isLocalIdentity()) return Boolean(store.get(LOCAL_SESSION_COOKIE)?.value)

  return store
    .getAll()
    .some(({ name, value }) => Boolean(value) && isHostedSessionCookie(name))
}
