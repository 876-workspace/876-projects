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

type Context = { params: Promise<{ jobId: string; linearId: string }> }

/** Manual match of one Linear user; a null userId keeps historical attribution only. */
export async function PUT(request: NextRequest, { params }: Context) {
  const auth: ApiContext = await requireApiAccess({
    module: 'projects',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response

  const body: unknown = await request.json().catch(() => null)
  const userId = (body as { userId?: unknown } | null)?.userId
  if (userId !== null && (typeof userId !== 'string' || userId.trim() === ''))
    return apiJson({ error: 'The mapping request is invalid.' }, { status: 422 })

  const { jobId, linearId } = await params
  const result = await integration.mapLinearPerson(
    auth.orgId,
    decodeURIComponent(jobId),
    decodeURIComponent(linearId),
    userId
  )
  if (result.error || !result.data)
    return apiJson(
      { error: result.error?.message ?? 'The person could not be mapped.' },
      { status: errorStatus(result.error?.code ?? '') }
    )
  return apiJson({ data: result.data })
}
