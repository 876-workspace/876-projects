import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import type { NextRequest } from 'next/server'

import { requireApiAccess } from '@/lib/auth/api-permission'
import { integration } from '@/lib/clients/integration'
import type { ApiContext } from '@/types/access'

export const runtime = 'nodejs'

type Context = { params: Promise<{ jobId: string }> }

/** Continues a paused or partially fetched GitHub import on the same job. */
export async function POST(_request: NextRequest, { params }: Context) {
  const auth: ApiContext = await requireApiAccess({
    module: 'integrations',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response

  const { jobId } = await params
  const result = await integration.resumeGitHubImport(
    auth.orgId,
    decodeURIComponent(jobId)
  )
  if (result.error || !result.data)
    return apiJson(
      { error: result.error?.message ?? 'The import could not be resumed.' },
      { status: result.error?.code === 'projects/import-job-not-found' ? 404 : 400 }
    )
  return apiJson({ data: result.data })
}
