import 'server-only'
import { createProjectsSessionClient } from '@876/projects/session'
import { apiJson } from '@876/projects/shared/core/api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { getAuthSession, isSignedSession } from '@/lib/auth/session'
import { projectsApiUrl } from '@/lib/configuration'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'

const APPROVAL_STATUS: Readonly<Record<string, number>> = {
  'projects/docs-approval-forbidden': 403,
  'projects/docs-approval-not-pending': 409,
}

/**
 * Approves a page that is awaiting approval. The approval is made with the
 * signed-in person's own access token, never the service credential: the
 * Projects API records who approved and refuses agents and service callers.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> }
) {
  const auth = await requireApiAccess({
    module: 'documentation',
    permission: 'docs.maintain',
  })
  if (auth.response) return auth.response
  const body = (await request.json().catch(() => null)) as {
    pageRef?: unknown
  } | null
  const pageRef = typeof body?.pageRef === 'string' ? body.pageRef.trim() : ''
  if (!pageRef)
    return apiJson({ error: 'Choose a page to approve.' }, { status: 422 })
  const session = await getAuthSession()
  if (!isSignedSession(session) || !session.accessToken)
    return apiJson({ error: 'Unauthorized.' }, { status: 401 })
  const { projectId } = await params
  const client = createProjectsSessionClient({
    baseUrl: projectsApiUrl(),
    accessToken: session.accessToken,
  })
  const result = await client.docs.approve(auth.orgId, projectId, pageRef, {
    signal: request.signal,
  })
  return apiJson(result, {
    status: result.error
      ? (APPROVAL_STATUS[result.error.code] ??
        projectsErrorStatus(result.error.code))
      : 200,
  })
}
