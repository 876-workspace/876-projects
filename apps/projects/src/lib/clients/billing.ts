import 'server-only'

import { create876Client } from '@876/billing'
import { redirect } from 'next/navigation'

import { getAuthSession, isSignedSession } from '@/lib/auth/session'

const baseUrl = process.env.BILLING_API_URL?.trim() || 'http://localhost:4004'

export function createBillingSessionClient(
  organizationId: string,
  accessToken?: string,
  requestId?: string
) {
  return create876Client({ baseUrl, accessToken, organizationId, requestId })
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
