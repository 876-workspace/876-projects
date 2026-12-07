import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as repository from './ai-catalog.repository.js'
import { brandKey } from './sources/models-dev.mapping.js'

export type BackfillCatalogLogosOptions = {
  apply?: boolean
}

export type BackfillCatalogLogosSummary = {
  apply: boolean
  organizationsUpdated: number
  providersUpdated: number
  modelsUpdated: number
}

export async function backfillCatalogLogos(
  options: BackfillCatalogLogosOptions = {}
): Promise<BackfillCatalogLogosSummary> {
  const apply = options.apply ?? false
  const now = toDbUnixSeconds(nowUnixSeconds()) as bigint

  const [organizations, providers, models] = await Promise.all([
    repository.findOrganizationsWithoutLogo(),
    repository.findProvidersWithoutIcon(),
    repository.findModelsWithoutIcon(),
  ])

  const orgUpdates: { key: string; logoKey: string }[] = []
  for (const org of organizations) {
    if (org.logoKey !== null || org.sourceKey === 'manual') continue
    const logoKey = brandKey('organizations', org.key)
    if (logoKey) orgUpdates.push({ key: org.key, logoKey })
  }

  const providerUpdates: { key: string; iconKey: string }[] = []
  for (const provider of providers) {
    if (provider.iconKey !== null || provider.sourceKey === 'manual') continue
    const iconKey = brandKey('providers', provider.key)
    if (iconKey) providerUpdates.push({ key: provider.key, iconKey })
  }

  const modelUpdates: { key: string; iconKey: string }[] = []
  for (const model of models) {
    if (
      model.iconKey !== null ||
      model.sourceKey === 'manual' ||
      !model.developerOrgKey
    ) {
      continue
    }
    const iconKey = brandKey('organizations', model.developerOrgKey)
    if (iconKey) modelUpdates.push({ key: model.key, iconKey })
  }

  if (!apply) {
    return {
      apply: false,
      organizationsUpdated: orgUpdates.length,
      providersUpdated: providerUpdates.length,
      modelsUpdated: modelUpdates.length,
    }
  }

  let organizationsUpdated = 0
  let providersUpdated = 0
  let modelsUpdated = 0

  if (
    orgUpdates.length > 0 ||
    providerUpdates.length > 0 ||
    modelUpdates.length > 0
  ) {
    await repository.withCatalogTransaction(async () => {
      for (const update of orgUpdates) {
        organizationsUpdated += await repository.updateOrganizationLogoIfNull(
          update.key,
          update.logoKey,
          now
        )
      }
      for (const update of providerUpdates) {
        providersUpdated += await repository.updateProviderIconIfNull(
          update.key,
          update.iconKey,
          now
        )
      }
      for (const update of modelUpdates) {
        modelsUpdated += await repository.updateModelIconIfNull(
          update.key,
          update.iconKey,
          now
        )
      }
    })
  }

  return {
    apply: true,
    organizationsUpdated,
    providersUpdated,
    modelsUpdated,
  }
}
