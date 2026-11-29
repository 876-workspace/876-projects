import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { CONTINUOUS_FRAGMENT_MAX_KEYS } from '@/features/docs/docs-continuous'
import { isDocsPageHidden } from '@/features/docs/docs-page-view'
import { buildDocsTieredView } from '@/features/docs/docs-tiers'
import { unitMetaFromPage } from '@/features/docs/docs-units'
import { docsPagePanelExamples } from '@/features/docs/components/docs-data'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'

/**
 * Lightweight fragment endpoint for continuous reference mode (spec §5.2):
 * `GET /api/projects/:projectId/docs/fragment?keys=<k1,k2>` returns
 * `{ items: [{ pageKey, detail, view, examples }] }` for the requested menu
 * pages, enforcing `projects.view` and omitting archived or hidden pages.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> }
) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response

  const rawKeys = new URL(request.url).searchParams.get('keys') ?? ''
  const keys = [
    ...new Set(
      rawKeys
        .split(',')
        .map((segment) => segment.trim())
        .filter((segment) => segment.length > 0)
    ),
  ]
  if (keys.length === 0)
    return apiJson(
      { error: 'Query parameter "keys" must list at least one page key.' },
      { status: 400 }
    )
  if (keys.length > CONTINUOUS_FRAGMENT_MAX_KEYS)
    return apiJson(
      {
        error: `At most ${CONTINUOUS_FRAGMENT_MAX_KEYS} page keys may be requested at once.`,
      },
      { status: 400 }
    )

  const { projectId } = await params
  const results = await Promise.all(
    keys.map((key) =>
      projects.docs.pageByKey(auth.orgId, projectId, key, {
        signal: request.signal,
      })
    )
  )

  let firstUnexpectedError: { code: string; message: string } | null = null
  const seenIds = new Set<string>()
  const items = []
  for (let index = 0; index < results.length; index += 1) {
    const result = results[index]!
    if (result.error) {
      if (
        result.error.code !== 'projects/docs-page-not-found' &&
        !firstUnexpectedError
      )
        firstUnexpectedError = result.error
      continue
    }
    const detail = result.data
    if (seenIds.has(detail.page.id)) continue
    seenIds.add(detail.page.id)
    const unit = unitMetaFromPage(detail.page)
    if (detail.page.lifecycle === 'archived' || isDocsPageHidden(detail, unit))
      continue
    items.push({
      pageKey: detail.page.key,
      detail,
      view: buildDocsTieredView(detail, unit),
      examples: docsPagePanelExamples(detail, unit),
    })
  }

  if (items.length === 0 && firstUnexpectedError)
    return apiJson(
      { data: null, error: firstUnexpectedError },
      { status: projectsErrorStatus(firstUnexpectedError.code) }
    )

  return apiJson({ items }, { status: 200 })
}
