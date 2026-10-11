import Link from 'next/link'

import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { LifecycleBadge } from '@/features/delivery/components/catalog-entries'

const linkClass =
  'focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2'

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
          className={`${linkClass} text-fg min-w-0 truncate text-[12.5px] font-medium`}
          href={href}
        >
          {name}
        </Link>
      ) : (
        <span className="text-fg min-w-0 truncate text-[12.5px] font-medium">
          {name}
        </span>
      )}
      <span className="text-fg-muted flex shrink-0 items-center gap-2 text-[11.5px]">
        {detail ? <span className="max-w-48 truncate">{detail}</span> : null}
        {badge ? <LifecycleBadge value={badge} /> : null}
      </span>
    </li>
  )
}

export async function CatalogModelsData({ orgId }: { orgId: string }) {
  const result = await projects.delivery.catalog.models(orgId, { limit: 100 })
  if (result.error)
    return (
      <ProjectsNotice
        title="Models unavailable"
        description={result.error.message}
      />
    )
  return (
    <ul>
      {result.data.data.map((model) => (
        <EntryRow
          key={model.id}
          href={`/delivery/ai-catalog/models/${encodeURIComponent(model.key)}`}
          name={model.name}
          detail={model.family ?? model.providerKey}
          badge={model.lifecycle ?? null}
        />
      ))}
    </ul>
  )
}

export async function CatalogHarnessesData({ orgId }: { orgId: string }) {
  const result = await projects.delivery.catalog.harnesses(orgId, {
    limit: 100,
  })
  if (result.error)
    return (
      <ProjectsNotice
        title="Harnesses unavailable"
        description={result.error.message}
      />
    )
  return (
    <ul>
      {result.data.data.map((harness) => (
        <EntryRow
          key={harness.id}
          href={`/delivery/ai-catalog/harnesses/${encodeURIComponent(harness.key)}`}
          name={harness.name}
          detail={harness.kind ?? null}
          badge={harness.status ?? null}
        />
      ))}
    </ul>
  )
}

export async function CatalogProvidersData({ orgId }: { orgId: string }) {
  const result = await projects.delivery.catalog.providers(orgId, {
    limit: 100,
  })
  if (result.error)
    return (
      <ProjectsNotice
        title="Providers unavailable"
        description={result.error.message}
      />
    )
  return (
    <ul>
      {result.data.data.map((provider) => (
        <EntryRow
          key={provider.id}
          name={provider.name}
          detail={provider.organizationKey ?? null}
        />
      ))}
    </ul>
  )
}

export async function CatalogRoutesData({ orgId }: { orgId: string }) {
  const result = await projects.delivery.catalog.routes(orgId, { limit: 100 })
  if (result.error)
    return (
      <ProjectsNotice
        title="Routes unavailable"
        description={result.error.message}
      />
    )
  return (
    <ul>
      {result.data.data.map((route) => (
        <EntryRow
          key={route.id}
          name={route.name}
          detail={route.gatewayProviderKey ?? null}
          badge={route.status ?? null}
        />
      ))}
    </ul>
  )
}

export async function CatalogOrganizationsData({ orgId }: { orgId: string }) {
  const result = await projects.delivery.catalog.organizations(orgId, {
    limit: 100,
  })
  if (result.error)
    return (
      <ProjectsNotice
        title="Organizations unavailable"
        description={result.error.message}
      />
    )
  return (
    <ul>
      {result.data.data.map((org) => (
        <EntryRow
          key={org.id}
          name={org.name}
          detail={org.type}
          badge={org.status}
        />
      ))}
    </ul>
  )
}
