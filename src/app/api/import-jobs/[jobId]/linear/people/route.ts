import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import type { NextRequest } from 'next/server'

import { requireApiAccess } from '@/lib/auth/api-permission'
import { integration } from '@/lib/clients/integration'
import type { ApiContext } from '@/types/access'

export const runtime = 'nodejs'

function errorStatus(code: string): 400 | 404 | 409 {
  if (code === 'projects/tenant-not-found' || code === 'projects/import-job-not-found')
    return 404
  return code === 'projects/import-job-not-ready' ? 409 : 400
}

type Context = { params: Promise<{ jobId: string }> }

/** Linear users of the job and the 876 members they map to. */
export async function GET(_request: NextRequest, { params }: Context) {
  const auth: ApiContext = await requireApiAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response

  const { jobId } = await params
  const result = await integration.listLinearPeople(auth.orgId, decodeURIComponent(jobId))
  if (result.error || !result.data)
    return apiJson(
      { error: result.error?.message ?? 'The people could not be loaded.' },
      { status: errorStatus(result.error?.code ?? '') }
    )
  return apiJson({ data: result.data })
}
