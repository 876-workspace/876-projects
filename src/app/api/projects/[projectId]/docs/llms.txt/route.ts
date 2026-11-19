import 'server-only'
import type { DocsSetKey, DocsSetMenu } from '@876/projects/contracts'
import { apiJson } from '@876/projects/shared/core/api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { unitMetaFromPage } from '@/features/docs/docs-units'
import { isDocsPageExportable } from '@/features/docs/docs-markdown'
import { projects } from '@/lib/clients/projects'
import {
  buildDocsLlmsTxt,
  resolvePublicLlmsOrigin,
} from '@/features/docs/docs-llms-txt'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'

const MENU_BATCH_SIZE = 8

type MenuTarget = {
  setKey: DocsSetKey
  productKey?: string
}

/**
 * Per-project `llms.txt` discovery index (spec §2, §5.4, §7):
 * - Enforces `projects.view` and only lists caller-readable, non-archived pages
 *   from the project's reader catalog.
 * - Emits deterministic canonical `.md` links under the 30 KB budget.
 * - Answers with `X-Robots-Tag: noindex` and `Vary: Accept`.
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

  const { projectId } = await params
  const catalogResult = await projects.docs.catalog(auth.orgId, projectId, {
    signal: request.signal,
  })
  if (catalogResult.error) {
    return apiJson(catalogResult, {
      status: projectsErrorStatus(catalogResult.error.code),
    })
  }

  const catalog = catalogResult.data
  const targets: MenuTarget[] = [
    ...catalog.projectSets.map((set) => ({ setKey: set.key })),
    ...catalog.products.flatMap((product) =>
      product.sets.map((set) => ({
        setKey: set.key,
        productKey: product.key,
      }))
    ),
  ]

  const menus: DocsSetMenu[] = []
  for (let i = 0; i < targets.length; i += MENU_BATCH_SIZE) {
    const batch = targets.slice(i, i + MENU_BATCH_SIZE)
    const results = await Promise.all(
      batch.map((target) =>
        projects.docs.setMenu(
          auth.orgId,
          projectId,
          target.setKey,
          target.productKey ? { product: target.productKey } : {},
          { signal: request.signal }
        )
      )
    )
    for (const result of results) {
      if (result.error) {
        const status = projectsErrorStatus(result.error.code)
        if (status === 404) continue
        return apiJson(result, { status })
      }
      menus.push(result.data)
    }
  }

  const pageKeys = new Set<string>()
  if (catalog.projectOverviewPageKey)
    pageKeys.add(catalog.projectOverviewPageKey)
  for (const product of catalog.products)
    if (product.overviewPageKey) pageKeys.add(product.overviewPageKey)
  for (const menu of menus)
    for (const group of menu.groups)
      for (const item of group.items) pageKeys.add(item.pageKey)

  const allowedPageKeys = new Set<string>()
  const pageInfo = new Map<string, { title: string; summary: string | null }>()
  const keyList = [...pageKeys].sort()
  for (let i = 0; i < keyList.length; i += MENU_BATCH_SIZE) {
    const batch = keyList.slice(i, i + MENU_BATCH_SIZE)
    const results = await Promise.all(
      batch.map((key) =>
        projects.docs.pageByKey(auth.orgId, projectId, key, {
          signal: request.signal,
        })
      )
    )
    for (const [index, result] of results.entries()) {
      if (result.error) {
        const status = projectsErrorStatus(result.error.code)
        if (status === 404) continue
        return apiJson(result, { status })
      }
      const detail = result.data
      if (!isDocsPageExportable(detail, unitMetaFromPage(detail.page))) continue
      const key = batch[index]!
      allowedPageKeys.add(key)
      pageInfo.set(key, {
        title: detail.page.title,
        summary: detail.page.summary ?? null,
      })
    }
  }

  const body = buildDocsLlmsTxt({
    allowedPageKeys,
    pageInfo,
    projectId,
    catalog,
    menus,
    origin: resolvePublicLlmsOrigin(request),
  })

  return new Response(body, {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'x-robots-tag': 'noindex',
      'cache-control': 'private, no-store',
      vary: 'Accept, Cookie, Authorization',
    },
  })
}
