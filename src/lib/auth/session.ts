import 'server-only'

import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { cache } from 'react'

import type { Current876Session, Signed876Session } from '@/types/auth'

import { verifySession876 } from './session-cookie.js'

const COOKIE_NAME = process.env.SESSION_COOKIE_NAME ?? '876-session'

import { isLocalIdentity } from '@/lib/configuration'
import { getLocalSession, LOCAL_SESSION_COOKIE } from './local-session.js'

async function resolveLocalSession(
  token: string
): Promise<Signed876Session | null> {
  const session = await getLocalSession(token)
  if (!session) return null
  return {
    user: {
      ...session.user,
      accountType: 'individual',
      orgId: session.organization.id,
    },
    accessToken: token,
  }
}

export async function getAuthSession(options?: {
  ensureSignedIn?: boolean
}): Promise<Current876Session> {
  return getCachedSession(options?.ensureSignedIn)
}

const getCachedSession = cache(async function getCachedSession(
  ensureSignedIn?: boolean
): Promise<Current876Session> {
  const cookieStore = await cookies()

  if (isLocalIdentity()) {
    const localCookie = cookieStore.get(LOCAL_SESSION_COOKIE)
    if (!localCookie?.value) {
      if (ensureSignedIn) redirect('/login')
      return { user: null }
    }
    const local = await resolveLocalSession(localCookie.value)
    if (!local) {
      if (ensureSignedIn) redirect('/login')
      return { user: null }
    }
    return local
  }

  const cookie = cookieStore.get(COOKIE_NAME)

  if (!cookie?.value) {
    if (ensureSignedIn) redirect('/login')
    return { user: null }
  }

  const session = await verifySession876(cookie.value)
  if (!session?.userId) {
    if (ensureSignedIn) redirect('/login')
    return { user: null }
  }

  return {
    user: {
      id: session.userId,
      email: session.email ?? '',
      accountType: session.accountType,
      orgId: session.orgId ?? null,
      firstName: session.firstName,
      lastName: session.lastName,
      avatar: session.avatar ?? null,
    },
    accessToken: session.accessToken,
  }
})

export function isSignedSession(
  session: Current876Session
): session is Signed876Session {
  return session.user !== null && session.user !== undefined
}
