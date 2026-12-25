'use client'

import Link from 'next/link'
import type {
  AiHarness,
  AiPlan,
  AiProvider,
  PlanPrice,
} from '@876/projects/contracts'

import { AiBrandIcon } from '@/ai/branding/react/ai-brand-icon'
import { formatDecimalPrice } from '@/ai/catalog/format'
import {
  catalogHref,
  contextLabel,
  developerName,
  familyOf,
  modelCells,
  type CatalogModel,
} from '@/ai/catalog/model-cells'
import type { PhoneRowDefinition } from '@/components/ui/phone-list'
import { completeColumns } from '@/design-system/data/complete-table'
import { DataTable } from '@/design-system/data/data-table'
import { Empty, EmptyHeader, EmptyTitle } from '@/design-system/data/empty'
import { Badge } from '@/design-system/primitives/badge'

const NONE = <span className="text-fg-muted">—</span>
const LINK = 'text-fg underline-offset-4 hover:underline'
const KEY_CELL = 'text-fg-muted font-mono text-xs'

const Nothing = ({ title }: { title: string }) => (
  <Empty>
    <EmptyHeader>
      <EmptyTitle>{title}</EmptyTitle>
    </EmptyHeader>
  </Empty>
)

const BrandLink = ({
  to,
  name,
  iconKey,
}: {
  to: string
  name: string
  iconKey: string | null | undefined
}) => (
  <Link href={to} className={`inline-flex items-center gap-2 ${LINK}`}>
    <AiBrandIcon iconKey={iconKey} name={name} size={16} />
    <span>{name}</span>
  </Link>
)

const providerHref = ({ key }: AiProvider) => catalogHref('providers', key)
const providerColumns = completeColumns<AiProvider>([
  {
    id: 'provider',
    label: 'Provider',
    value: ({ name }) => name,
    cell: (provider) => (
      <BrandLink
        to={providerHref(provider)}
        name={provider.name}
        iconKey={provider.iconKey}
      />
    ),
  },
  {
    id: 'developer',
    label: 'Developer',
    value: ({ organizationKey }) => organizationKey,
    cell: ({ organizationKey }) =>
      organizationKey ? (
        <Link
          href={catalogHref('developers', organizationKey)}
          className={LINK}
        >
          {organizationKey}
        </Link>
      ) : (
        NONE
      ),
  },
  {
    id: 'key',
    label: 'Key',
    value: ({ key }) => key,
    cell: ({ key }) => key,
    cellClassName: KEY_CELL,
  },
])
const providerRow: PhoneRowDefinition<AiProvider> = {
  key: ({ key }) => key,
  href: providerHref,
  chevron: true,
  leading: ({ iconKey, name }) => (
    <AiBrandIcon iconKey={iconKey} name={name} size={16} />
  ),
  primary: ({ name }) => name,
  secondary: ({ key, organizationKey }) => [key, organizationKey],
}

export function ProvidersTable({ rows }: { rows: AiProvider[] }) {
  return (
    <DataTable
      caption="Providers"
      columns={providerColumns}
      data={rows}
      getRowId={({ key }) => key}
      getRowHref={providerHref}
      phoneRow={providerRow}
      emptyState={<Nothing title="No providers recorded" />}
    />
  )
}

const harnessHref = ({ key }: AiHarness) => catalogHref('harnesses', key)
const openSourceLabel = ({ openSource }: AiHarness) =>
  openSource == null ? null : openSource ? 'Yes' : 'No'
const harnessColumns = completeColumns<AiHarness>([
  {
    id: 'harness',
    label: 'Harness',
    value: ({ name }) => name,
    cell: (harness) => (
      <BrandLink
        to={harnessHref(harness)}
        name={harness.name}
        iconKey={harness.iconKey}
      />
    ),
  },
  {
    id: 'kind',
    label: 'Kind',
    value: ({ kind }) => kind,
    cell: ({ kind }) => kind ?? '—',
    cellClassName: 'text-fg-muted',
  },
  {
    id: 'status',
    label: 'Status',
    value: ({ status }) => status,
    cell: ({ status }) =>
      status ? (
        <Badge tone={status === 'active' ? 'positive' : 'neutral'}>
          {status}
        </Badge>
      ) : (
        NONE
      ),
  },
  {
    id: 'openSource',
    label: 'Open source',
    value: openSourceLabel,
    cell: (harness) => openSourceLabel(harness) ?? '—',
    cellClassName: 'text-fg-muted',
  },
  {
    id: 'key',
    label: 'Key',
    value: ({ key }) => key,
    cell: ({ key }) => key,
    cellClassName: KEY_CELL,
  },
])
const harnessRow: PhoneRowDefinition<AiHarness> = {
  key: ({ key }) => key,
  href: harnessHref,
  chevron: true,
  leading: ({ iconKey, name }) => (
    <AiBrandIcon iconKey={iconKey} name={name} size={16} />
  ),
  primary: ({ name }) => name,
  secondary: ({ status, kind, key }) => [status, kind, key],
}

export function HarnessesTable({ rows }: { rows: AiHarness[] }) {
  return (
    <DataTable
      caption="Harnesses"
      columns={harnessColumns}
      data={rows}
      getRowId={({ key }) => key}
      getRowHref={harnessHref}
      phoneRow={harnessRow}
      emptyState={<Nothing title="No harnesses recorded" />}
    />
  )
}

function priceLabel(price: PlanPrice): string {
  const amount = formatDecimalPrice(price.amount, price.currency)
  const basis = price.basis === 'seat' ? '/seat' : ''
  const label = price.label ? ` (${price.label})` : ''
  return `${amount}${basis}/${price.period}${label}`
}

function pricesLabel({ prices, kind }: AiPlan): string {
  if (prices.length > 0) return prices.map(priceLabel).join(' · ')
  return kind === 'credits' || kind === 'api' ? 'Pay-as-you-go' : '—'
}

const familyName = ({
  familyKey,
  familyName: name,
}: AiPlan['families'][number]) => name ?? familyKey

const planColumns = completeColumns<AiPlan>([
  {
    id: 'plan',
    label: 'Plan',
    value: ({ name }) => name,
    cell: (plan) => (
      <span className="flex flex-wrap items-center gap-1.5">
        <span className="text-fg">{plan.name}</span>
        <Badge tone={plan.shared ? 'neutral' : 'info'}>
          {plan.shared ? 'Shared' : 'Private'}
        </Badge>
        {plan.status !== 'active' ? (
          <Badge tone="warning">{plan.status}</Badge>
        ) : null}
      </span>
    ),
  },
  {
    id: 'provider',
    label: 'Provider',
    value: ({ providerKey }) => providerKey,
    cell: ({ providerKey }) => (
      <BrandLink
        to={catalogHref('providers', providerKey)}
        name={providerKey}
        iconKey={`providers/${providerKey}`}
      />
    ),
  },
  {
    id: 'price',
    label: 'Price',
    cell: pricesLabel,
    cellClassName: 'tabular-nums whitespace-normal',
  },
  {
    id: 'families',
    label: 'Included families',
    cell: ({ families }) =>
      families.length === 0 ? (
        NONE
      ) : (
        <span className="flex flex-wrap gap-1.5">
          {families.map((family) => (
            <Link
              key={family.familyKey}
              href={catalogHref('families', family.familyKey)}
              className="border-line text-fg hover:bg-hover rounded-control border px-2 py-0.5 text-xs"
            >
              {familyName(family)}
            </Link>
          ))}
        </span>
      ),
  },
  {
    id: 'source',
    label: 'Source',
    align: 'right',
    cell: ({ sourceUrl }) =>
      sourceUrl ? (
        <a
          href={sourceUrl}
          target="_blank"
          rel="noreferrer"
          className="text-accent-fg underline-offset-4 hover:underline"
        >
          Pricing page
        </a>
      ) : (
        NONE
      ),
  },
])
// A plan has no page of its own; a tap shows where to read more.
const planRow: PhoneRowDefinition<AiPlan> = {
  key: ({ id }) => id,
  leading: ({ providerKey }) => (
    <AiBrandIcon
      iconKey={`providers/${providerKey}`}
      name={providerKey}
      size={16}
    />
  ),
  primary: ({ name }) => name,
  secondary: (plan) => [
    plan.status === 'active' ? null : plan.status,
    pricesLabel(plan),
    ...plan.families.map(familyName),
  ],
  actions: ({ providerKey, sourceUrl }) => [
    { label: 'Open provider', href: catalogHref('providers', providerKey) },
    ...(sourceUrl ? [{ label: 'Pricing page', href: sourceUrl }] : []),
  ],
}

export function AiPlansTable({ rows }: { rows: AiPlan[] }) {
  return (
    <DataTable
      caption="Plans"
      columns={planColumns}
      data={rows}
      getRowId={({ id }) => id}
      phoneRow={planRow}
      emptyState={<Nothing title="No plans recorded" />}
    />
  )
}

const modelHref = ({ model }: CatalogModel) => catalogHref('models', model.key)
const modelColumns = completeColumns<CatalogModel>([
  {
    id: 'model',
    label: 'Model',
    value: ({ model }) => model.name,
    cell: modelCells.model,
  },
  {
    id: 'developer',
    label: 'Developer',
    value: developerName,
    cell: modelCells.developer,
  },
  {
    id: 'family',
    label: 'Family',
    value: (item) => familyOf(item)?.name,
    cell: modelCells.family,
  },
  {
    id: 'lifecycle',
    label: 'Lifecycle',
    value: ({ deprecated }) => (deprecated ? 'Deprecated' : null),
    cell: ({ deprecated }) =>
      deprecated ? <Badge tone="warning">Deprecated</Badge> : NONE,
  },
  {
    id: 'efforts',
    label: 'Efforts',
    cell: modelCells.efforts,
    cellClassName: 'text-fg-muted',
  },
  {
    id: 'context',
    label: 'Context',
    align: 'right',
    value: ({ model }) => model.contextWindow,
    cell: modelCells.context,
    cellClassName: 'tabular-nums',
  },
  {
    id: 'used',
    label: 'Used in 30 days',
    align: 'right',
    value: ({ usage30d }) => usage30d,
    cell: modelCells.used,
    cellClassName: 'tabular-nums',
  },
])
const WITHOUT_DEVELOPER = { developer: false }
const modelRow: PhoneRowDefinition<CatalogModel> = {
  key: ({ model }) => model.key,
  href: modelHref,
  chevron: true,
  primary: ({ model }) => model.name,
  secondary: (item) => [
    item.deprecated ? 'Deprecated' : null,
    developerName(item),
    contextLabel(item),
  ],
}

/** The models of one developer or family, all of them. */
export function CatalogModelsTable({
  rows,
  showDeveloper = true,
  emptyTitle,
}: {
  rows: CatalogModel[]
  showDeveloper?: boolean
  emptyTitle: string
}) {
  return (
    <DataTable
      caption="Models"
      columns={modelColumns}
      columnVisibility={showDeveloper ? undefined : WITHOUT_DEVELOPER}
      data={rows}
      getRowId={({ model }) => model.key}
      getRowHref={modelHref}
      phoneRow={modelRow}
      emptyState={<Nothing title={emptyTitle} />}
    />
  )
}
