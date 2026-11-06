import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import type { NextRequest } from 'next/server'

import { requireApiAccess } from '@/lib/auth/api-permission'
import { integration } from '@/lib/clients/integration'
import { startLinearImportInputSchema } from '@/types/integrations'
import type { ApiContext } from '@/types/access'

export const runtime = 'nodejs'

function errorStatus(code: string): 400 | 404 {
  return code === 'projects/tenant-not-found' ? 404 : 400
}

/** Starts a read-only Linear API import dry run. The token is never echoed. */
export async function POST(request: NextRequest) {
  const auth: ApiContext = await requireApiAccess({
    module: 'integrations',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response

  const parsed = startLinearImportInputSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!parsed.success)
    return apiJson(
      { error: 'Enter a Linear API key or OAuth token to import from.' },
      { status: 400 }
    )

  const result = await integration.startLinearImport(auth.orgId, parsed.data)
  if (result.error || !result.data)
    return apiJson(
      { error: result.error?.message ?? 'The import could not be started.' },
      { status: errorStatus(result.error?.code ?? '') }
    )
  return apiJson({ data: result.data }, { status: 201 })
}
