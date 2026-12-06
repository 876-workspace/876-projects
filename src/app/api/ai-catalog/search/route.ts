import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import {
  AI_CATALOG_SEARCH_CAPABILITIES,
  aiLifecycleSchema,
  type AiCatalogSearchCapability,
} from '@876/projects/contracts'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'

const VALID_CAPABILITIES = new Set<string>(AI_CATALOG_SEARCH_CAPABILITIES)

export async function GET(request: Request) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'delivery.view',
  })
  if (auth.response) return auth.response

  const { searchParams } = new URL(request.url)
  const q = searchParams.get('q')?.trim() || undefined
  const developer = searchParams.get('developer')?.trim() || undefined
  const family = searchParams.get('family')?.trim() || undefined
  const harness = searchParams.get('harness')?.trim() || undefined
  const rawLifecycle = searchParams.get('lifecycle')?.trim() || undefined
  const lifecycleParsed = rawLifecycle
    ? aiLifecycleSchema.safeParse(rawLifecycle)
    : null
  const lifecycle = lifecycleParsed?.success ? lifecycleParsed.data : undefined
  const capability = searchParams
    .getAll('capability')
    .filter((value): value is AiCatalogSearchCapability =>
      VALID_CAPABILITIES.has(value)
    )
  const rawLimit = searchParams.get('limit')
  const parsedLimit = rawLimit ? Number.parseInt(rawLimit, 10) : undefined
  const limit =
    parsedLimit !== undefined &&
    Number.isFinite(parsedLimit) &&
    parsedLimit >= 1
      ? Math.min(parsedLimit, 50)
      : undefined
  const startingAfter =
    searchParams.get('starting_after')?.trim() ||
    searchParams.get('startingAfter')?.trim() ||
    undefined

  const result = await projects.delivery.catalog.search(auth.orgId, {
    q,
    developer,
    family,
    capabilities: capability.length > 0 ? capability : undefined,
    lifecycle,
    harness,
    limit,
    startingAfter,
  })

  return apiJson(result, {
    status: result.error ? projectsErrorStatus(result.error.code) : 200,
    headers: { 'Cache-Control': 'private, no-store' },
  })
}
