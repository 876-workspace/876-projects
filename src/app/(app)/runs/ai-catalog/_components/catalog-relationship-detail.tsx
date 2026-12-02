import Link from 'next/link'
import { projects } from '@/lib/clients/projects'
import { CatalogFacts } from '@/features/delivery/components/catalog-entries'
import { Callout } from '@/design-system/data/callout'

export async function CatalogueRelationshipData({
  orgId,
  entryKey,
  kind,
}: {
  orgId: string
  entryKey: string
  kind: 'organizations' | 'providers' | 'routes'
}) {
  const result =
    kind === 'organizations'
      ? await projects.delivery.catalog.organization(orgId, entryKey)
      : kind === 'providers'
        ? await projects.delivery.catalog.provider(orgId, entryKey)
        : await projects.delivery.catalog.route(orgId, entryKey)
  if (result.error)
    return (
      <Callout tone="negative" role="alert" label="Catalogue entry unavailable">
        {result.error.message}
      </Callout>
    )
  const entry = result.data
  const facts = [
    { label: 'Key', value: entry.key },
    { label: 'Name', value: entry.name },
  ]
  if (entry.object === 'projects.ai-organization')
    facts.push(
      { label: 'Legal name', value: entry.legalName ?? 'Unknown' },
      { label: 'Type', value: entry.type },
      { label: 'Verification', value: entry.verificationStatus },
      { label: 'Website', value: entry.websiteUrl ?? 'Unknown' },
      { label: 'Description', value: entry.description ?? 'Unknown' }
    )
  if (entry.object === 'projects.ai-provider')
    facts.push({ label: 'Website', value: entry.websiteUrl ?? 'Unknown' })
  if (entry.object === 'projects.ai-route')
    facts.push(
      { label: 'Kind', value: entry.kind ?? 'Unknown' },
      { label: 'Status', value: entry.status ?? 'Unknown' }
    )
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-fg text-sm font-medium">{entry.name}</h2>
      <CatalogFacts facts={facts} />
      {entry.object === 'projects.ai-provider' && entry.organizationKey ? (
        <Link
          href={`/runs/ai-catalog/organizations/${encodeURIComponent(entry.organizationKey)}`}
        >
          Organization
        </Link>
      ) : null}
      {entry.object === 'projects.ai-route' && entry.gatewayProviderKey ? (
        <Link
          href={`/runs/ai-catalog/providers/${encodeURIComponent(entry.gatewayProviderKey)}`}
        >
          Gateway provider
        </Link>
      ) : null}
      <CatalogueRelatedEntries orgId={orgId} entryKey={entryKey} kind={kind} />
    </div>
  )
}

async function CatalogueRelatedEntries({
  orgId,
  entryKey,
  kind,
}: {
  orgId: string
  entryKey: string
  kind: 'organizations' | 'providers' | 'routes'
}) {
  if (kind === 'routes') {
    const result = await projects.delivery.catalog.harnessModels(orgId, {
      route: entryKey,
      limit: 100,
    })
    return (
      <section>
        <h3>Harness exposures</h3>
        {result.error ? (
          <Callout tone="negative" role="alert" label="Exposures unavailable">
            {result.error.message}
          </Callout>
        ) : (
          <ul>
            {result.data.data.map((binding) => (
              <li key={binding.id}>
                <Link
                  href={`/runs/ai-catalog/models/${encodeURIComponent(binding.modelKey)}`}
                >
                  {binding.rawModelIdentifier}
                </Link>{' '}
                ·{' '}
                <Link
                  href={`/runs/ai-catalog/harnesses/${encodeURIComponent(binding.harnessKey)}`}
                >
                  {binding.harnessKey}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    )
  }
  const [models, harnesses, providers] = await Promise.all([
    projects.delivery.catalog.models(orgId, {
      ...(kind === 'organizations'
        ? { organization: entryKey }
        : { provider: entryKey }),
      limit: 100,
    }),
    kind === 'organizations'
      ? projects.delivery.catalog.harnesses(orgId, {
          organization: entryKey,
          limit: 100,
        })
      : null,
    kind === 'organizations'
      ? projects.delivery.catalog.providers(orgId, {
          organization: entryKey,
          limit: 100,
        })
      : null,
  ])
  return (
    <div className="flex flex-col gap-4">
      {(
        [
          { title: 'Models', kind: 'models', result: models },
          { title: 'Harnesses', kind: 'harnesses', result: harnesses },
          { title: 'Providers', kind: 'providers', result: providers },
        ] as const
      ).map((section) =>
        section.result ? (
          <section key={section.kind}>
            <h3>{section.title}</h3>
            {section.result.error ? (
              <Callout
                tone="negative"
                role="alert"
                label={`${section.title} unavailable`}
              >
                {section.result.error.message}
              </Callout>
            ) : (
              <>
                <ul>
                  {section.result.data.data.map((record) => (
                    <li key={record.id}>
                      <Link
                        href={`/runs/ai-catalog/${section.kind}/${encodeURIComponent(record.key)}`}
                      >
                        {record.name}
                      </Link>
                    </li>
                  ))}
                </ul>
                {section.result.data.has_more ? (
                  <Link
                    href={`/runs/ai-catalog?tab=${section.kind}&${kind === 'organizations' ? 'organization' : 'provider'}=${encodeURIComponent(entryKey)}`}
                  >
                    View all {section.title.toLowerCase()}
                  </Link>
                ) : null}
              </>
            )}
          </section>
        ) : null
      )}
    </div>
  )
}
