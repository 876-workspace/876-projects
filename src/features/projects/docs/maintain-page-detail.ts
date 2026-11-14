import 'server-only'
import { createProjectsSessionClient } from '@876/projects/session'
import { projects } from '@/lib/clients/projects'
import { getAuthSession, isSignedSession } from '@/lib/auth/session'
import { projectsApiUrl } from '@/lib/configuration'

/**
 * Reads a Docs page for the Maintain view. A viewer with `docs.maintain` reads
 * with the signed-in person's own access token and `includePending`, because
 * the Projects API only returns content awaiting approval to a verified
 * maintainer person (never to the service credential or an agent). That is
 * what lets a new page that has never been published open before approval.
 * Everyone else gets the ordinary reader detail.
 */
export async function readMaintainPageDetail(input: {
  orgId: string
  projectId: string
  pageKey: string
  canMaintain: boolean
}) {
  if (input.canMaintain) {
    const session = await getAuthSession()
    if (isSignedSession(session) && session.accessToken) {
      return createProjectsSessionClient({
        baseUrl: projectsApiUrl(),
        accessToken: session.accessToken,
      }).docs.pageByKey(input.orgId, input.projectId, input.pageKey, {
        includePending: true,
      })
    }
  }
  return projects.docs.pageByKey(input.orgId, input.projectId, input.pageKey)
}
