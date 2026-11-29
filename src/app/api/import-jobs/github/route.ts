import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import type { NextRequest } from 'next/server'
import { z } from 'zod'

import { requireApiAccess } from '@/lib/auth/api-permission'
import { integration } from '@/lib/clients/integration'
import type { ApiContext } from '@/types/access'

export const runtime = 'nodejs'

const startGitHubImportSchema = z.strictObject({
  repositoryId: z.string().trim().min(1),
  projectId: z.string().trim().min(1).nullable().optional(),
  includeComments: z.boolean().optional(),
})

function errorStatus(code: string): 400 | 404 {
  return code === 'projects/tenant-not-found' ||
    code === 'projects/github-repository-not-connected'
    ? 404
    : 400
}

/** Starts a GitHub import dry run for a connected repository. */
export async function POST(request: NextRequest) {
  const auth: ApiContext = await requireApiAccess({
    module: 'integrations',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response

  const parsed = startGitHubImportSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!parsed.success)
    return apiJson(
      { error: 'Choose a connected repository to import from.' },
      { status: 400 }
    )

  const result = await integration.startGitHubImport(auth.orgId, parsed.data)
  if (result.error || !result.data)
    return apiJson(
      { error: result.error?.message ?? 'The import could not be started.' },
      { status: errorStatus(result.error?.code ?? '') }
    )
  return apiJson({ data: result.data }, { status: 201 })
}
