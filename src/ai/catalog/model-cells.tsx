import type { ReactNode } from 'react'
import Link from 'next/link'
import type { AiCatalogSearchResult } from '@876/projects/contracts'

import { Badge } from '@/design-system/primitives/badge'

import { formatTokenCount, isNewModel } from './format'
import { ModelName } from './model-name'

/** A catalogue model as every list of models shows it. */
export type CatalogModel = Omit<AiCatalogSearchResult, 'matchedOn'>

export const catalogHref = (
  section: 'models' | 'developers' | 'families' | 'providers' | 'harnesses',
  key: string
) => `/runs/ai-catalog/${section}/${encodeURIComponent(key)}`

export const developerName = ({ model }: CatalogModel): string | null =>
  model.developerName ?? model.developerOrgKey ?? null

/** The closest family of a model, by key and name. */
export function familyOf({ familyPath, model }: CatalogModel) {
  const leaf = familyPath.at(-1)
  if (leaf) return leaf
  return model.familyKey
    ? { key: model.familyKey, name: model.familyName ?? model.familyKey }
    : null
}

const NONE = <span className="text-fg-muted">—</span>

const CatalogLink = ({ href, name }: { href: string; name: string }) => (
  <Link href={href} className="block truncate hover:underline">
    {name}
  </Link>
)

/** The cells that lists of catalogue models share, by column ID. */
export const modelCells = {
  model: ({ model, installed }) => (
    <span className="flex min-w-0 flex-wrap items-center gap-1.5">
      <ModelName
        modelKey={model.key}
        name={model.name}
        iconKey={model.iconKey}
        developerLogoKey={model.developerLogoKey}
        showEffort={false}
        className="text-fg"
      />
      {isNewModel(model.releasedAt) ? <Badge tone="info">New</Badge> : null}
      {installed ? (
        <Badge variant="outline" tone="neutral">
          Installed
        </Badge>
      ) : null}
    </span>
  ),
  developer: (item) => {
    const name = developerName(item)
    return item.model.developerOrgKey && name ? (
      <CatalogLink
        href={catalogHref('developers', item.model.developerOrgKey)}
        name={name}
      />
    ) : (
      NONE
    )
  },
  family: (item) => {
    const family = familyOf(item)
    return family ? (
      <CatalogLink
        href={catalogHref('families', family.key)}
        name={family.name}
      />
    ) : (
      NONE
    )
  },
  efforts: ({ efforts }) => efforts.join(', ') || NONE,
  context: ({ model }) => formatTokenCount(model.contextWindow),
  used: ({ usage30d }) => usage30d.toLocaleString('en-US'),
} satisfies Record<string, (item: CatalogModel) => ReactNode>

export const contextLabel = ({ model }: CatalogModel) =>
  model.contextWindow
    ? `${formatTokenCount(model.contextWindow)} context`
    : null
