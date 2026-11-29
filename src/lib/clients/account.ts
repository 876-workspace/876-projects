import 'server-only'

import { getHostServices } from './host.js'
import { redirect } from 'next/navigation'

import { getAuthSession, isSignedSession } from '@/lib/auth/session'

/** Account session authority is bound to the signed-in Projects user per request. */
export async function getAccount() {
  const session = await getAuthSession()
  if (!isSignedSession(session) || !session.accessToken) redirect('/login')

  return getHostServices({ accessToken: session.accessToken }).account
}
