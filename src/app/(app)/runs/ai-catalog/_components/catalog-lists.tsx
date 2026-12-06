import Link from 'next/link'

import { projects } from '@/lib/clients/projects'
import { LifecycleBadge } from '@/features/delivery/components/catalog-entries'
import { CatalogObservationReview } from '@/features/delivery/components/catalog-observation-review'
import { Callout } from '@/design-system/data/callout'

const linkClass =
  'focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2'

export async function CatalogReviewData({ orgId, query, search }: ListProps) {
  const result = await projects.delivery.catalog.observations(orgId, {
    ...query,
    status: 'needs-review',
  })
  if (result.error)
    return (
      <Callout tone="negative" role="alert" label="Observations unavailable">
        {result.error.message}
      </Callout>
    )
  return (
    <>
      <ul>
        {result.data.data.map((observation) => (
          <li
            key={observation.id}
            className="border-line border-b py-3 text-xs"
          >
            <p className="font-medium break-all">
              {observation.rawModelIdentifier}
            </p>
            <p>
              Harness: {observation.harnessKey ?? 'Unknown'} · Route:{' '}
              {observation.routeKey ?? 'Unknown'} · Provider:{' '}
              {observation.reportedProviderKey ?? 'Unknown'}
            </p>
            <p>
              First seen:{' '}
              {new Date(observation.firstSeenAt * 1000).toISOString()} · Last
              seen: {new Date(observation.lastSeenAt * 1000).toISOString()} ·
              Occurrences: {observation.occurrenceCount}
            </p>
            <CatalogObservationReview observationId={observation.id} />
          </li>
        ))}
      </ul>
      {result.data.data.length === 0 ? (
        <p>No unresolved observations.</p>
      ) : null}
      <NextPage
        search={search}
        hasMore={result.data.has_more}
        lastId={result.data.data.at(-1)?.id}
      />
    </>
  )
}

function EntryRow({
  href,
  name,
  detail,
  badge,
}: {
  href?: string
  name: string
  detail?: string | null
  badge?: string | null
}) {
  return (
    <li className="border-line flex min-h-[34px] items-baseline justify-between gap-3 border-b py-2">
      {href ? (
        <Link
          className={`${linkClass} text-fg text-small min-w-0 truncate font-medium`}
          href={href}
        >
          {name}
        </Link>
      ) : (
        <span className="text-fg text-small min-w-0 truncate font-medium">
          {name}
        </span>
      )}
      <span className="text-fg-muted text-caption flex shrink-0 items-center gap-2">
        {detail ? <span className="max-w-48 truncate">{detail}</span> : null}
        {badge ? <LifecycleBadge value={badge} /> : null}
      </span>
    </li>
  )
}

type ListProps = {
  orgId: string
  query: Parameters<typeof projects.delivery.catalog.models>[1]
  search: string
}

function NextPage({
  search,
  hasMore,
  lastId,
}: {
  search: string
  hasMore: boolean
  lastId?: string
}) {
  const params = new URLSearchParams(search)
  if (lastId) params.set('startingAfter', lastId)
  return (
    <nav aria-label="Catalogue pagination" className="mt-4 flex gap-4 text-xs">
      <Link
        href={`/runs/ai-catalog?${new URLSearchParams([...new URLSearchParams(search)].filter(([key]) => key !== 'startingAfter'))}`}
      >
        First page
      </Link>
      {hasMore && lastId ? (
        <Link href={`/runs/ai-catalog?${params}`}>Next page</Link>
      ) : null}
    </nav>
  )
}

export async function CatalogModelsData({ orgId, query, search }: ListProps) {
  const result = await projects.delivery.catalog.models(orgId, query)
  if (result.error)
    return (
      <Callout tone="negative" role="alert" label="Models unavailable">
        {result.error.message}
      </Callout>
    )
  return (
    <>
      <ul>
        {result.data.data.map((model) => (
          <EntryRow
            key={model.id}
            href={`/runs/ai-catalog/models/${encodeURIComponent(model.key)}`}
            name={model.name}
            detail={model.familyKey ?? model.providerKey}
            badge={model.lifecycle ?? null}
          />
        ))}
      </ul>
      <NextPage
        search={search}
        hasMore={result.data.has_more}
        lastId={result.data.data.at(-1)?.id}
      />
    </>
  )
}

export async function CatalogHarnessesData({
  orgId,
  query,
  search,
}: ListProps) {
  const result = await projects.delivery.catalog.harnesses(orgId, query)
  if (result.error)
    return (
      <Callout tone="negative" role="alert" label="Harnesses unavailable">
        {result.error.message}
      </Callout>
    )
  return (
    <>
      <ul>
        {result.data.data.map((harness) => (
          <EntryRow
            key={harness.id}
            href={`/runs/ai-catalog/harnesses/${encodeURIComponent(harness.key)}`}
            name={harness.name}
            detail={harness.kind ?? null}
            badge={harness.status ?? null}
          />
        ))}
      </ul>
      <NextPage
        search={search}
        hasMore={result.data.has_more}
        lastId={result.data.data.at(-1)?.id}
      />
    </>
  )
}

export async function CatalogProvidersData({
  orgId,
  query,
  search,
}: ListProps) {
  const result = await projects.delivery.catalog.providers(orgId, query)
  if (result.error)
    return (
      <Callout tone="negative" role="alert" label="Providers unavailable">
        {result.error.message}
      </Callout>
    )
  return (
    <>
      <ul>
        {result.data.data.map((provider) => (
          <EntryRow
            key={provider.id}
            href={`/runs/ai-catalog/providers/${encodeURIComponent(provider.key)}`}
            name={provider.name}
            detail={provider.organizationKey ?? null}
          />
        ))}
      </ul>
      <NextPage
        search={search}
        hasMore={result.data.has_more}
        lastId={result.data.data.at(-1)?.id}
      />
    </>
  )
}

export async function CatalogRoutesData({ orgId, query, search }: ListProps) {
  const result = await projects.delivery.catalog.routes(orgId, query)
  if (result.error)
    return (
      <Callout tone="negative" role="alert" label="Routes unavailable">
        {result.error.message}
      </Callout>
    )
  return (
    <>
      <ul>
        {result.data.data.map((route) => (
          <EntryRow
            key={route.id}
            href={`/runs/ai-catalog/routes/${encodeURIComponent(route.key)}`}
            name={route.name}
            detail={route.gatewayProviderKey ?? null}
            badge={route.status ?? null}
          />
        ))}
      </ul>
      <NextPage
        search={search}
        hasMore={result.data.has_more}
        lastId={result.data.data.at(-1)?.id}
      />
    </>
  )
}

export async function CatalogOrganizationsData({
  orgId,
  query,
  search,
}: ListProps) {
  const result = await projects.delivery.catalog.organizations(orgId, query)
  if (result.error)
    return (
      <Callout tone="negative" role="alert" label="Organizations unavailable">
        {result.error.message}
      </Callout>
    )
  return (
    <>
      <ul>
        {result.data.data.map((org) => (
          <EntryRow
            key={org.id}
            href={`/runs/ai-catalog/organizations/${encodeURIComponent(org.key)}`}
            name={org.name}
            detail={org.type}
            badge={org.status}
          />
        ))}
      </ul>
      <NextPage
        search={search}
        hasMore={result.data.has_more}
        lastId={result.data.data.at(-1)?.id}
      />
    </>
  )
}
