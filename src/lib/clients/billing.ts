import 'server-only'

import { getHostServices } from './host.js'
import { redirect } from 'next/navigation'

import { getAuthSession, isSignedSession } from '@/lib/auth/session'

export function createBillingSessionClient(
  organizationId: string,
  accessToken?: string,
  requestId?: string
) {
  return getHostServices({ accessToken, organizationId, requestId }).billing
}

export async function getBillingClient(organizationId: string) {
  const session = await getAuthSession()
  if (!isSignedSession(session) || !session.accessToken) redirect('/login')
  return createBillingSessionClient(organizationId, session.accessToken)
}

export async function findBillingProjectForProjectsProject(
  organizationId: string,
  projectsProjectId: string,
  accessToken?: string
) {
  const client = createBillingSessionClient(organizationId, accessToken)
  const listed = await client.projects.list()
  if (listed.error || !listed.data) return { data: null, error: listed.error }
  const match = listed.data.data.find(
    (project) => project.projectsProjectId === projectsProjectId
  )
  return { data: match ?? null, error: null }
}
