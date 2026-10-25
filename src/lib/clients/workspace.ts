import 'server-only'

import { getHostServices } from './host.js'
import { redirect } from 'next/navigation'

import { getAuthSession, isSignedSession } from '@/lib/auth/session'

/** Core Workspace authority is bound to the signed-in Projects user, so it is request-scoped. */
export async function getWorkspace() {
  const session = await getAuthSession()
  if (!isSignedSession(session) || !session.accessToken) redirect('/login')

  return getHostServices({ accessToken: session.accessToken }).workspace
}
