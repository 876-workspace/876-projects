import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import type { NextRequest } from 'next/server'

import { csvDownload, searchParamsOf, serviceFailure } from '@/app/api/_lib/reporting-api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { exportWorkItemsQuerySchema } from '@/types/integrations'
import { integration } from '@/lib/clients/integration'
import type { ApiContext } from '@/types/access'

export const runtime = 'nodejs'

export async function GET(request: NextRequest) {
  const auth: ApiContext = await requireApiAccess({
    module: 'issues',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response

  const parsed = exportWorkItemsQuerySchema.safeParse(searchParamsOf(request))
  if (!parsed.success)
    return apiJson({ error: 'Enter a valid export query.' }, { status: 422 })

  const result = await integration.exportWorkItemsCsv(auth.orgId, parsed.data)
  if (result.error || result.data === null)
    return serviceFailure(result.error, 'Work items could not be exported.')

  return csvDownload(result.data, 'work-items.csv')
}
