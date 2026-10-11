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

export const metadata: Metadata = { title: 'Catalogue harness' }

async function HarnessDetailData({
  orgId,
  harnessKey,
}: {
  orgId: string
  harnessKey: string
}) {
  const [harnessResult, bindingsResult] = await Promise.all([
    projects.delivery.catalog.harness(orgId, harnessKey),
    projects.delivery.catalog.harnessModels(orgId, {
      harness: harnessKey,
      limit: 100,
    }),
  ])
  if (harnessResult.error)
    return (
      <ProjectsNotice
        title="Harness unavailable"
        description={harnessResult.error.message}
      />
    )
  const harness = harnessResult.data
  const organization = harness.organizationKey
    ? await projects.delivery.catalog.organization(
        orgId,
        harness.organizationKey
      )
    : null
  const bindings = bindingsResult.error ? [] : bindingsResult.data.data
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-fg text-[15px] font-medium">{harness.name}</h2>
        <LifecycleBadge value={harness.status ?? null} />
      </div>
      <ProjectsCard>
        <CatalogFacts
          facts={[
            { label: 'Key', value: harness.key },
            { label: 'Kind', value: harness.kind ?? null },
            {
              label: 'Steward',
              value:
                organization?.data?.name ??
                harness.organizationKey ??
                'Unknown',
            },
            { label: 'Repository', value: harness.repositoryUrl ?? 'Unknown' },
            {
              label: 'Verification',
              value: harness.verificationStatus ?? 'Unknown',
            },
            { label: 'Source', value: harness.sourceKey ?? 'Unknown' },
            {
              label: 'Capabilities',
              value:
                harness.capabilities.length > 0
                  ? harness.capabilities.join(', ')
                  : null,
            },
            {
              label: 'Open source',
              value:
                harness.openSource === null || harness.openSource === undefined
                  ? null
                  : harness.openSource
                    ? 'Yes'
                    : 'No',
            },
            { label: 'Documentation', value: harness.documentationUrl ?? null },
          ]}
        />
      </ProjectsCard>
      {harness.organizationKey ? (
        <Link
          href={`/delivery/ai-catalog/organizations/${encodeURIComponent(harness.organizationKey)}`}
        >
          Organization details
        </Link>
      ) : null}
      {organization?.error ? (
        <ProjectsNotice
          title="Organization unavailable"
          description={organization.error.message}
        />
      ) : null}
      <section aria-label="Exposed models" className="flex flex-col gap-3">
        <h3 className="text-fg text-[13.5px] font-medium">
          Models currently exposed
        </h3>
        <ProjectsCard>
          {bindingsResult.error ? (
            <ProjectsNotice
              title="Model exposures unavailable"
              description={bindingsResult.error.message}
            />
          ) : (
            <OptionDescriptorsList bindings={bindings} />
          )}
        </ProjectsCard>
      </section>
    </div>
  )
}

export default async function AiCatalogHarnessPage({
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
            href="/delivery/ai-catalog?tab=harnesses"
            className="hover:text-fg"
          >
            AI Runtime Catalogue
          </Link>
        }
        title={decodeURIComponent(key)}
      />
      <Suspense fallback={<ProjectsSkeleton className="h-52" />}>
        <HarnessDetailData orgId={orgId} harnessKey={key} />
      </Suspense>
      <Suspense fallback={<ProjectsSkeleton className="h-24" />}>
        <CatalogUsageData orgId={orgId} kind="harness" entryKey={key} />
      </Suspense>
    </div>
  )
}
