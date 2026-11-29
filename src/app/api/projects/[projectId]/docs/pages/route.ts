import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'

import { requireApiAccess } from '@/lib/auth/api-permission'
import {
  docsBulkErrorStatus,
  listMaintainerDocsPages,
} from '@/features/docs/docs-bulk-server'

/**
 * Lists Docs pages for maintainers, optionally including archived pages
 * (`?includeArchived=true`). Readers without `docs.maintain` are refused.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> }
) {
  const auth = await requireApiAccess({
    module: 'documentation',
    permission: 'docs.maintain',
  })
  if (auth.response) return auth.response

  const rawIncludeArchived = new URL(request.url).searchParams.get(
    'includeArchived'
  )
  if (
    rawIncludeArchived !== null &&
    rawIncludeArchived !== 'true' &&
    rawIncludeArchived !== 'false'
  ) {
    return apiJson(
      {
        data: null,
        error: {
          code: 'projects/invalid-request',
          message: 'Query parameter "includeArchived" must be true or false.',
        },
      },
      { status: 422 }
    )
  }

  const { projectId } = await params
  const result = await listMaintainerDocsPages({
    orgId: auth.orgId,
    projectId,
    userId: auth.userId,
    includeArchived: rawIncludeArchived === 'true',
    signal: request.signal,
  })

  return apiJson(result, {
    status: result.error ? docsBulkErrorStatus(result.error.code) : 200,
  })
}
