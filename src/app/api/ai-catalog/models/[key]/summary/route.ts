import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import {
  extractCapabilityLabels,
  extractModelEfforts,
} from '@/ai/catalog/format'
import type { ModelHoverSummary } from '@/ai/catalog/types'

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ key: string }> }
) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'delivery.view',
  })
  if (auth.response) return auth.response

  const { key } = await params
  const modelKey = decodeURIComponent(key)

  const [modelResult, pricesResult, usageResult] = await Promise.all([
    projects.delivery.catalog.model(auth.orgId, modelKey),
    projects.delivery.catalog.modelPrices(auth.orgId, modelKey),
    projects.delivery.catalog.usage(auth.orgId, 'model', modelKey),
  ])

  if (modelResult.error) {
    return apiJson(modelResult, {
      status: projectsErrorStatus(modelResult.error.code),
      headers: { 'Cache-Control': 'private, no-store' },
    })
  }

  const model = modelResult.data
  let familyPath: Array<{ key: string; name: string }> = []
  if (model.familyKey) {
    const familyResult = await projects.delivery.catalog.family(
      auth.orgId,
      model.familyKey
    )
    if (!familyResult.error && familyResult.data.path.length > 0) {
      familyPath = familyResult.data.path
    } else {
      familyPath = [
        { key: model.familyKey, name: model.familyName ?? model.familyKey },
      ]
    }
  }

  const prices = pricesResult.error ? [] : pricesResult.data.data
  const directRouteKey = `direct:${model.providerKey}`
  const directRow =
    prices.find(
      (row) => row.routeKey === directRouteKey && row.serviceTier === null
    ) ??
    prices.find((row) => row.routeKey === directRouteKey) ??
    null

  const summary: ModelHoverSummary = {
    model: {
      key: model.key,
      name: model.name,
      providerKey: model.providerKey,
      developerOrgKey: model.developerOrgKey ?? null,
      developerName: model.developerName ?? model.developerOrgKey ?? null,
      developerLogoKey: model.developerLogoKey ?? null,
      iconKey: model.iconKey ?? null,
      lifecycle: model.lifecycle ?? null,
      openWeights: model.openWeights ?? null,
      contextWindow: model.contextWindow ?? null,
      maxOutputTokens: model.maxOutputTokens ?? null,
      knowledgeCutoff: model.knowledgeCutoff ?? null,
      releasedAt: model.releasedAt ?? null,
      deprecatedAt: model.deprecatedAt ?? null,
    },
    familyPath,
    efforts: extractModelEfforts(model.metadata),
    capabilities: extractCapabilityLabels(
      model.capabilities,
      model.openWeights
    ),
    directPrice: directRow
      ? {
          inputPerMillion: directRow.inputPerMillion,
          outputPerMillion: directRow.outputPerMillion,
          currency: directRow.currency,
        }
      : null,
    usage30d: usageResult.error ? 0 : usageResult.data.executions,
  }

  return apiJson(
    { data: summary, error: null },
    {
      status: 200,
      headers: { 'Cache-Control': 'private, max-age=60' },
    }
  )
}
