import {
  findCatalogModel,
  type CatalogModelIdentity,
} from '@876/projects/shared/ai-branding/index'
import { splitEffortSuffix } from './ai-catalog.effort.js'

/**
 * The catalog model a session's shown id names. Some tools write the effort
 * into the id, so a miss is tried again without that suffix.
 */
export function findShownModel<T extends CatalogModelIdentity>(
  reported: string,
  models: readonly T[]
): T | null {
  const found = findCatalogModel(reported, models)
  if (found) return found
  const split = splitEffortSuffix(reported)
  return split ? findCatalogModel(split.base, models) : null
}
