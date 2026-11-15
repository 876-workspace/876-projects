import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { docsPageMarkdown } from '@/features/docs/docs-markdown'
import { isDocsPageHidden } from '@/features/docs/docs-page-view'
import { unitMetaFromPage } from '@/features/docs/docs-units'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'

/**
 * A published Docs page as Markdown: the same view the reader renders, read
 * through the same Docs read and access as the page. Pages the reader hides
 * answer 404.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ projectId: string; key: string[] }> }
) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response
  const { projectId, key } = await params
  const result = await projects.docs.pageByKey(
    auth.orgId,
    projectId,
    key.map(decodeURIComponent).join('/'),
    { signal: request.signal }
  )
  if (result.error)
    return apiJson(result, { status: projectsErrorStatus(result.error.code) })
  const unit = unitMetaFromPage(result.data.page)
  if (isDocsPageHidden(result.data, unit))
    return apiJson({ error: 'Page not found.' }, { status: 404 })
  return new Response(docsPageMarkdown(result.data, unit), {
    headers: { 'content-type': 'text/markdown; charset=utf-8' },
  })
}
