import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { canAccess, resolveAccessContext } from '@/lib/auth/access-context'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import {
  docsPageMarkdown,
  isDocsPageExportable,
} from '@/features/docs/docs-markdown'
import { unitMetaFromPage } from '@/features/docs/docs-units'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'

function joinMarkdownPageKey(segments: string[]): string {
  return segments.map(decodeURIComponent).join('/')
}

async function resolveCanMaintain(
  userId: string | undefined,
  orgId: string
): Promise<boolean> {
  if (!userId) return false
  const resolution = await resolveAccessContext(userId, orgId)
  return (
    resolution.status === 'ok' &&
    canAccess(resolution.context, 'docs.maintain')
  )
}

/**
 * A published Docs page as deterministic Markdown (spec §4.1 #5, §4.2 #18, §5.4):
 * walks the sanitized Markdoc AST, enforces `{% visibility %}` and page/section
 * visibility rules, accepts canonical `.md` URLs, and answers 404 for hidden,
 * non-internal, or archived pages.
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
  const exactKey = joinMarkdownPageKey(key)
  if (!exactKey) return apiJson({ error: 'Page not found.' }, { status: 404 })
  const fetchPage = (pageKey: string) =>
    projects.docs.pageByKey(auth.orgId, projectId, pageKey, {
      signal: request.signal,
    })
  let result = await fetchPage(exactKey)
  if (
    result.error &&
    projectsErrorStatus(result.error.code) === 404 &&
    exactKey.endsWith('.md') &&
    exactKey.length > 3
  ) {
    result = await fetchPage(exactKey.slice(0, -3))
  }
  if (result.error)
    return apiJson(result, { status: projectsErrorStatus(result.error.code) })
  const unit = unitMetaFromPage(result.data.page)
  if (!isDocsPageExportable(result.data, unit))
    return apiJson({ error: 'Page not found.' }, { status: 404 })
  const canMaintain = await resolveCanMaintain(auth.userId, auth.orgId)
  return new Response(docsPageMarkdown(result.data, unit, { canMaintain }), {
    headers: {
      'content-type': 'text/markdown; charset=utf-8',
      'x-robots-tag': 'noindex',
      'cache-control': 'private, no-store',
      vary: 'Accept, Cookie, Authorization',
    },
  })
}
