import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import type { NextRequest } from 'next/server'

import { requireApiAccess } from '@/lib/auth/api-permission'
import { integration } from '@/lib/clients/integration'
import type { ApiContext } from '@/types/access'

export const runtime = 'nodejs'

function errorStatus(code: string): 400 | 403 | 404 | 409 {
  if (code === 'projects/export-policy-blocked') return 403
  if (code === 'projects/tenant-not-found' || code === 'projects/import-job-not-found')
    return 404
  return code === 'projects/import-job-not-ready' ? 409 : 400
}

type Context = { params: Promise<{ jobId: string }> }

/** The reconciliation report: JSON by default, `?format=csv` as a download. */
export async function GET(request: NextRequest, { params }: Context) {
  const auth: ApiContext = await requireApiAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response

  const { jobId } = await params
  const id = decodeURIComponent(jobId)
  if (request.nextUrl.searchParams.get('format') === 'csv') {
    const csv = await integration.downloadLinearReportCsv(auth.orgId, id)
    if (csv.error || csv.data === null)
      return apiJson(
        { error: csv.error?.message ?? 'The report could not be loaded.' },
        { status: errorStatus(csv.error?.code ?? '') }
      )
    return new Response(csv.data, {
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'cache-control': 'private, no-store',
        'content-disposition': `attachment; filename="linear-import-${id}.csv"`,
      },
    })
  }
  const result = await integration.retrieveLinearReport(auth.orgId, id)
  if (result.error || !result.data)
    return apiJson(
      { error: result.error?.message ?? 'The report could not be loaded.' },
      { status: errorStatus(result.error?.code ?? '') }
    )
  return apiJson({ data: result.data })
}
