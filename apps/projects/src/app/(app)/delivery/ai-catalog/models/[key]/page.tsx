import { CatalogUsageData } from '@/features/delivery/components/catalog-usage'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'

import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { projects } from '@/lib/clients/projects'
import {
  CatalogFacts,
  LifecycleBadge,
  OptionDescriptorsList,
} from '@/features/delivery/components/catalog-entries'

export const metadata: Metadata = { title: 'Catalogue model' }

async function ModelDetailData({
  orgId,
  modelKey,
}: {
  orgId: string
  modelKey: string
}) {
  const [modelResult, bindingsResult, providerBindings] = await Promise.all([
    projects.delivery.catalog.model(orgId, modelKey),
    projects.delivery.catalog.harnessModels(orgId, {
      model: modelKey,
      limit: 100,
    }),
    projects.delivery.catalog.providerModels(orgId, {
      model: modelKey,
      limit: 100,
    }),
  ])
  if (modelResult.error)
    return (
      <ProjectsNotice
        title="Model unavailable"
        description={modelResult.error.message}
      />
    )
  const model = modelResult.data
  const bindings = bindingsResult.error ? [] : bindingsResult.data.data
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-fg text-[15px] font-medium">{model.name}</h2>
        <LifecycleBadge value={model.lifecycle ?? null} />
      </div>
      <ProjectsCard>
        <CatalogFacts
          facts={[
            { label: 'Canonical key', value: model.key },
            { label: 'Provider', value: model.providerKey },
            { label: 'Family', value: model.family ?? null },
            {
              label: 'Developer organization',
              value: model.developerOrgKey ?? 'Unknown',
            },
            {
              label: 'Verification',
              value: model.verificationStatus ?? 'Unknown',
            },
            { label: 'Source', value: model.sourceKey ?? 'Unknown' },
            {
              label: 'Aliases',
              value: model.aliases.join(', ') || 'None recorded',
            },
            {
              label: 'First seen',
              value:
                model.firstSeenAt == null
                  ? 'Unknown'
                  : new Date(model.firstSeenAt * 1000).toISOString(),
            },
            {
              label: 'Last seen',
              value:
                model.lastSeenAt == null
                  ? 'Unknown'
                  : new Date(model.lastSeenAt * 1000).toISOString(),
            },
            {
              label: 'Last verified',
              value:
                model.lastVerifiedAt == null
                  ? 'Unknown'
                  : new Date(model.lastVerifiedAt * 1000).toISOString(),
            },
            {
              label: 'Capabilities',
              value: model.capabilities
                ? Object.entries(model.capabilities)
                    .filter(([, supported]) => supported)
                    .map(([capability]) => capability)
                    .join(', ') || null
                : null,
            },
            {
              label: 'Context window',
              value: model.contextWindow ? String(model.contextWindow) : null,
            },
            {
              label: 'Max output tokens',
              value: model.maxOutputTokens
                ? String(model.maxOutputTokens)
                : null,
            },
            { label: 'Documentation', value: model.documentationUrl ?? null },
          ]}
        />
      </ProjectsCard>
      <div className="flex gap-4 text-xs">
        <Link
          href={`/delivery/ai-catalog/providers/${encodeURIComponent(model.providerKey)}`}
        >
          Native provider
        </Link>
        {model.developerOrgKey ? (
          <Link
            href={`/delivery/ai-catalog/organizations/${encodeURIComponent(model.developerOrgKey)}`}
          >
            Developer organization
          </Link>
        ) : null}
      </div>
      <section aria-label="Provider-native runtime controls">
        <h3 className="text-sm font-medium">
          Provider-native runtime controls
        </h3>
        {providerBindings.error ? (
          <ProjectsNotice
            title="Provider controls unavailable"
            description={providerBindings.error.message}
          />
        ) : (
          <OptionDescriptorsList bindings={providerBindings.data.data} />
        )}
      </section>
      <section
        aria-label="Harness availability"
        className="flex flex-col gap-3"
      >
        <h3 className="text-fg text-[13.5px] font-medium">
          Harness availability
        </h3>
        <ProjectsCard>
          {bindingsResult.error ? (
            <ProjectsNotice
              title="Harness exposures unavailable"
              description={bindingsResult.error.message}
            />
          ) : (
            <OptionDescriptorsList bindings={bindings} />
          )}
          {!bindingsResult.error && bindingsResult.data.has_more ? (
            <p>
              More harness exposures are available through catalogue discovery.
            </p>
          ) : null}
        </ProjectsCard>
      </section>
    </div>
  )
}

export default async function AiCatalogModelPage({
  params,
}: {
  params: Promise<{ key: string }>
}) {
  await requireAppAccess({ module: 'delivery', permission: 'delivery.view' })
  const { orgId } = await requireProjectsContext()
  const { key } = await params
  if (!key.trim()) notFound()
  return (
    <div className="projects-page">
      <ProjectsPageHeader
        eyebrow={
          <Link
            href="/delivery/ai-catalog?tab=models"
            className="hover:text-fg"
          >
            AI Runtime Catalogue
          </Link>
        }
        title={decodeURIComponent(key)}
      />
      <Suspense fallback={<ProjectsSkeleton className="h-52" />}>
        <ModelDetailData orgId={orgId} modelKey={key} />
      </Suspense>
      <Suspense fallback={<ProjectsSkeleton className="h-24" />}>
        <CatalogUsageData orgId={orgId} kind="model" entryKey={key} />
      </Suspense>
    </div>
  )
}
