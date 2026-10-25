import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import {
  csvDownload,
  searchParamsOf,
  serviceFailure,
} from '@/app/api/_lib/reporting-api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import {
  aiDeliveryExportSchema,
  aiDeliveryExportQuerySchema,
} from '@/types/reporting'

export const runtime = 'nodejs'

export async function GET(
  request: Request,
  context: { params: Promise<{ report: string[] }> }
) {
  const name = aiDeliveryExportSchema.safeParse(
    (await context.params).report.join('/')
  )
  if (!name.success)
    return apiJson({ error: 'Report not found.' }, { status: 404 })

  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'delivery.view',
  })
  if (auth.response) return auth.response

  const query = aiDeliveryExportQuerySchema.safeParse(searchParamsOf(request))
  if (!query.success)
    return apiJson(
      { error: 'Enter a valid report period and project.' },
      { status: 422 }
    )

  const reports = projects.reports.aiDelivery
  const operations = {
    overview: reports.overview,
    results: reports.results,
    orchestration: reports.orchestration,
    retries: reports.retries,
    'usage/model': reports.usage.model,
    'usage/provider': reports.usage.provider,
    'usage/harness': reports.usage.harness,
    'usage/route': reports.usage.route,
  }
  const csv = await operations[name.data](auth.orgId, {
    ...query.data,
    format: 'csv',
    signal: request.signal,
  })
  if (csv.error)
    return serviceFailure(
      csv.error,
      'The AI Delivery report could not be exported.'
    )

  return csvDownload(csv.data, `ai-delivery-${name.data.replace('/', '-')}.csv`)
}
