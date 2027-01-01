import 'server-only'

import { getAuthSession, isSignedSession } from './session'

export type ViewerProfile = {
  id: string
  name: string | null
  avatar: string | null
}

/** The signed-in person as others see them; no name when none was given. */
export async function viewerProfile(userId: string): Promise<ViewerProfile> {
  const session = await getAuthSession()
  const user = isSignedSession(session) ? session.user : null
  return {
    id: userId,
    name: [user?.firstName, user?.lastName].filter(Boolean).join(' ') || null,
    avatar: user?.avatar ?? null,
  }
}
