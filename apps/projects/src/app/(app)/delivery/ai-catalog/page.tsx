import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'

import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import {
  CatalogHarnessesData,
  CatalogModelsData,
  CatalogOrganizationsData,
  CatalogProvidersData,
  CatalogRoutesData,
} from './_components/catalog-lists'

export const metadata: Metadata = { title: 'AI Runtime Catalogue' }

const TABS = [
  { key: 'models', label: 'Models' },
  { key: 'harnesses', label: 'Harnesses' },
  { key: 'providers', label: 'Providers' },
  { key: 'routes', label: 'Routes' },
  { key: 'organizations', label: 'Organizations' },
] as const

type CatalogTab = (typeof TABS)[number]['key']

function parseTab(value: string | undefined): CatalogTab {
  return TABS.some((tab) => tab.key === value)
    ? (value as CatalogTab)
    : 'models'
}

export default async function AiCatalogPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>
}) {
  await requireAppAccess({ module: 'delivery', permission: 'delivery.view' })
  const { orgId } = await requireProjectsContext()
  const tab = parseTab((await searchParams).tab)
  return (
    <div className="projects-page">
      <ProjectsPageHeader
        eyebrow={
          <Link href="/delivery" className="hover:text-fg">
            Delivery
          </Link>
        }
        title="AI Runtime Catalogue"
      />
      <nav
        aria-label="Catalogue sections"
        className="flex flex-wrap gap-4 text-[12.5px]"
      >
        {TABS.map((entry) => (
          <Link
            key={entry.key}
            href={`/delivery/ai-catalog?tab=${entry.key}`}
            aria-current={entry.key === tab ? 'page' : undefined}
            className={
              entry.key === tab
                ? 'text-fg font-medium underline underline-offset-4'
                : 'text-fg-muted hover:text-fg'
            }
          >
            {entry.label}
          </Link>
        ))}
      </nav>
      <ProjectsCard>
        <Suspense fallback={<ProjectsSkeleton className="h-24" />}>
          {tab === 'models' ? (
            <CatalogModelsData orgId={orgId} />
          ) : tab === 'harnesses' ? (
            <CatalogHarnessesData orgId={orgId} />
          ) : tab === 'providers' ? (
            <CatalogProvidersData orgId={orgId} />
          ) : tab === 'routes' ? (
            <CatalogRoutesData orgId={orgId} />
          ) : (
            <CatalogOrganizationsData orgId={orgId} />
          )}
        </Suspense>
      </ProjectsCard>
    </div>
  )
}
