'use client'

import type { AiModelListRow } from '@876/projects/contracts'

import { formatInputOutputPrice } from '@/ai/catalog/format'
import {
  catalogHref,
  contextLabel,
  developerName,
  modelCells,
} from '@/ai/catalog/model-cells'
import { Badge } from '@/design-system/primitives/badge'
import { formatDate } from '@/features/projects/format-date'
import type { ServedRows } from '@/lib/views/view-list-request'

import { choiceLabel, DateCell, NONE } from './list-cells'
import { ListSection } from './list-section'
import type { ListDefinition, ListPage } from './list-types'

const lifecycleLabel = ({ lifecycle }: AiModelListRow) =>
  choiceLabel('projects.ai-models', 'lifecycle', lifecycle)

const priceLabel = ({ price }: AiModelListRow) =>
  price &&
  formatInputOutputPrice(
    price.inputPerMillion,
    price.outputPerMillion,
    price.currency
  )

const definition: ListDefinition<AiModelListRow> = {
  copy: {
    section: 'Models',
    noun: 'models',
    empty: { title: 'No models in the catalogue yet' },
    noResults: { title: 'No models match' },
    error: { title: 'Models could not be loaded' },
  },
  searchPlaceholder: 'Search models, families, developers or efforts…',
  href: ({ model }) => catalogHref('models', model.key),
  columns: () => ({
    model: { cell: modelCells.model },
    developer: { cell: modelCells.developer },
    family: { cell: modelCells.family },
    efforts: { cell: modelCells.efforts, cellClassName: 'text-fg-muted' },
    context: { cell: modelCells.context, cellClassName: 'tabular-nums' },
    price: {
      cell: (row) => priceLabel(row) ?? NONE,
      cellClassName: 'tabular-nums',
    },
    used: { cell: modelCells.used, cellClassName: 'tabular-nums' },
    lifecycle: {
      cell: (row) =>
        row.deprecated ? (
          <Badge tone="warning">{lifecycleLabel(row)}</Badge>
        ) : (
          <span className="text-fg-muted">{lifecycleLabel(row)}</span>
        ),
    },
    released: {
      cell: ({ model }) => <DateCell value={model.releasedAt ?? null} />,
      cellClassName: 'text-fg-muted tabular-nums',
    },
  }),
  phoneRow: () => ({
    label: ({ model }) => `Open ${model.name}`,
    primary: ({ model }) => model.name,
    secondary: (row) => [
      row.deprecated ? lifecycleLabel(row) : null,
      developerName(row),
      contextLabel(row),
      priceLabel(row),
    ],
    meta: ({ model }) =>
      model.releasedAt ? formatDate(model.releasedAt) : null,
  }),
  groupValue: ({ lifecycle, model }, field) =>
    field === 'lifecycle'
      ? lifecycle
      : field === 'developer'
        ? (model.developerOrgKey ?? null)
        : null,
  groupLabel: (row, field) =>
    field === 'developer' ? (developerName(row) ?? 'No developer') : undefined,
}

export function AiModelsList({
  served,
}: {
  served: ServedRows<ListPage<AiModelListRow>>
}) {
  return <ListSection definition={definition} served={served} />
}
