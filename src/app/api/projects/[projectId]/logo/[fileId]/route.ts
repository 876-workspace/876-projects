import 'server-only'
import { PROJECT_LOGO_CSP } from '@876/projects/project-identity'
import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

export async function GET(
  request: Request,
  context: { params: Promise<{ projectId: string; fileId: string }> }
) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response
  const { projectId, fileId } = await context.params
  const result = await projects.projects.readLogo(
    auth.orgId,
    projectId,
    fileId,
    {
      signal: request.signal,
    }
  )
  if (result.error) return projectsFailure(result.error)
  const etag = `"${encodeURIComponent(fileId)}"`
  const headers = {
    'Content-Type': result.data.contentType,
    'Content-Security-Policy': PROJECT_LOGO_CSP,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-cache',
    Vary: 'Cookie',
    ETag: etag,
  }
  if (request.headers.get('if-none-match') === etag)
    return new Response(null, { status: 304, headers })
  return new Response(result.data.bytes as BodyInit, { headers })
}
