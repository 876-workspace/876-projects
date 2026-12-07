import Link from 'next/link'
import type { AiCatalogSearchResult } from '@876/projects/contracts'
import { ModelName } from '@/ai/catalog/model-name'
import {
  formatInputOutputPrice,
  formatTokenCount,
  isDeprecatedModel,
  isNewModel,
} from '@/ai/catalog/format'
import { Badge } from '@/design-system/primitives/badge'

export type DirectPriceSummary = {
  inputPerMillion: string | null
  outputPerMillion: string | null
  currency: string
}

export function CatalogModelList({
  items,
  pricesByModelKey,
  developerLogoKey = null,
  showDeveloper = true,
  emptyLabel = 'No models found.',
}: {
  items: readonly AiCatalogSearchResult[]
  pricesByModelKey?: Readonly<Record<string, DirectPriceSummary | null>>
  developerLogoKey?: string | null
  showDeveloper?: boolean
  emptyLabel?: string
}) {
  if (items.length === 0) {
    return <p className="text-fg-muted text-small py-4">{emptyLabel}</p>
  }

  return (
    <div className="min-w-0">
      {/* Desktop table */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-line text-fg-muted border-b text-xs font-medium">
              <th className="py-2 pr-4 font-medium">Model</th>
              {showDeveloper ? (
                <th className="py-2 pr-4 font-medium">Developer</th>
              ) : null}
              <th className="py-2 pr-4 font-medium">Family</th>
              <th className="py-2 pr-4 font-medium">Efforts</th>
              <th className="py-2 pr-4 text-right font-medium">Context</th>
              {pricesByModelKey ? (
                <th className="py-2 pr-4 text-right font-medium">
                  API price / 1M
                </th>
              ) : null}
              <th className="py-2 text-right font-medium">Used 30d</th>
            </tr>
          </thead>
          <tbody className="divide-divider divide-y">
            {items.map((item) => {
              const { model } = item
              const showNew = isNewModel(model.releasedAt)
              const showDeprecated =
                item.deprecated || isDeprecatedModel(model)
              const leafFamily = item.familyPath.at(-1)
              const price = pricesByModelKey?.[model.key] ?? null
              return (
                <tr key={model.key} className="align-middle">
                  <td className="py-2.5 pr-4">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <ModelName
                        modelKey={model.key}
                        name={model.name}
                        iconKey={model.iconKey}
                        developerLogoKey={
                          model.developerLogoKey ?? developerLogoKey
                        }
                        showEffort={false}
                        className="text-fg font-medium"
                      />
                      {showNew ? (
                        <Badge variant="pill" tone="info">
                          New
                        </Badge>
                      ) : null}
                      {showDeprecated ? (
                        <Badge variant="pill" tone="warning">
                          Deprecated
                        </Badge>
                      ) : null}
                      {item.installed ? (
                        <Badge variant="outline" tone="neutral">
                          Installed
                        </Badge>
                      ) : null}
                    </div>
                  </td>
                  {showDeveloper ? (
                    <td className="py-2.5 pr-4 text-xs">
                      {model.developerOrgKey ? (
                        <Link
                          href={`/runs/ai-catalog/developers/${encodeURIComponent(model.developerOrgKey)}`}
                          className="text-fg hover:underline underline-offset-4"
                        >
                          {model.developerName ?? model.developerOrgKey}
                        </Link>
                      ) : (
                        <span className="text-fg-muted">—</span>
                      )}
                    </td>
                  ) : null}
                  <td className="py-2.5 pr-4 text-xs">
                    {leafFamily ? (
                      <Link
                        href={`/runs/ai-catalog/families/${encodeURIComponent(leafFamily.key)}`}
                        className="text-fg hover:underline underline-offset-4"
                      >
                        {leafFamily.name}
                      </Link>
                    ) : model.familyKey ? (
                      <Link
                        href={`/runs/ai-catalog/families/${encodeURIComponent(model.familyKey)}`}
                        className="text-fg hover:underline underline-offset-4"
                      >
                        {model.familyName ?? model.familyKey}
                      </Link>
                    ) : (
                      <span className="text-fg-muted">—</span>
                    )}
                  </td>
                  <td className="text-fg-muted py-2.5 pr-4 text-xs">
                    {item.efforts.length > 0 ? item.efforts.join(', ') : '—'}
                  </td>
                  <td className="text-fg py-2.5 pr-4 text-right text-xs tabular-nums">
                    {formatTokenCount(model.contextWindow)}
                  </td>
                  {pricesByModelKey ? (
                    <td className="text-fg py-2.5 pr-4 text-right text-xs tabular-nums">
                      {price
                        ? formatInputOutputPrice(
                            price.inputPerMillion,
                            price.outputPerMillion,
                            price.currency
                          )
                        : '—'}
                    </td>
                  ) : null}
                  <td className="text-fg py-2.5 text-right text-xs tabular-nums">
                    {item.usage30d}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Stacked mobile rows (390px) */}
      <ul className="divide-divider flex flex-col divide-y md:hidden">
        {items.map((item) => {
          const { model } = item
          const showNew = isNewModel(model.releasedAt)
          const showDeprecated = item.deprecated || isDeprecatedModel(model)
          const leafFamily = item.familyPath.at(-1)
          const price = pricesByModelKey?.[model.key] ?? null
          return (
            <li key={model.key} className="flex flex-col gap-1.5 py-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <ModelName
                  modelKey={model.key}
                  name={model.name}
                  iconKey={model.iconKey}
                  developerLogoKey={model.developerLogoKey ?? developerLogoKey}
                  showEffort={false}
                  className="text-fg font-medium"
                />
                {showNew ? (
                  <Badge variant="pill" tone="info">
                    New
                  </Badge>
                ) : null}
                {showDeprecated ? (
                  <Badge variant="pill" tone="warning">
                    Deprecated
                  </Badge>
                ) : null}
                {item.installed ? (
                  <Badge variant="outline" tone="neutral">
                    Installed
                  </Badge>
                ) : null}
              </div>
              <div className="text-fg-muted flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                {showDeveloper && model.developerOrgKey ? (
                  <Link
                    href={`/runs/ai-catalog/developers/${encodeURIComponent(model.developerOrgKey)}`}
                    className="hover:text-fg underline-offset-4 hover:underline"
                  >
                    {model.developerName ?? model.developerOrgKey}
                  </Link>
                ) : null}
                {leafFamily ? (
                  <Link
                    href={`/runs/ai-catalog/families/${encodeURIComponent(leafFamily.key)}`}
                    className="hover:text-fg underline-offset-4 hover:underline"
                  >
                    {leafFamily.name}
                  </Link>
                ) : null}
              </div>
              <dl className="text-fg-muted grid grid-cols-2 gap-x-4 gap-y-1 text-xs tabular-nums">
                <div className="flex justify-between gap-2">
                  <dt>Context</dt>
                  <dd className="text-fg">
                    {formatTokenCount(model.contextWindow)}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt>Used 30d</dt>
                  <dd className="text-fg">{item.usage30d}</dd>
                </div>
                {pricesByModelKey ? (
                  <div className="flex justify-between gap-2">
                    <dt>API price</dt>
                    <dd className="text-fg">
                      {price
                        ? formatInputOutputPrice(
                            price.inputPerMillion,
                            price.outputPerMillion,
                            price.currency
                          )
                        : '—'}
                    </dd>
                  </div>
                ) : null}
                <div className="flex justify-between gap-2">
                  <dt>Efforts</dt>
                  <dd className="text-fg truncate">
                    {item.efforts.length > 0 ? item.efforts.join(', ') : '—'}
                  </dd>
                </div>
              </dl>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
