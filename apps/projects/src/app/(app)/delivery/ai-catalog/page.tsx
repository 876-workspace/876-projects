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
  CatalogReviewData,
} from './_components/catalog-lists'

export const metadata: Metadata = { title: 'AI Runtime Catalogue' }

const TABS = [
  { key: 'models', label: 'Models' },
  { key: 'harnesses', label: 'Harnesses' },
  { key: 'providers', label: 'Providers' },
  { key: 'routes', label: 'Routes' },
  { key: 'organizations', label: 'Organizations' },
  { key: 'review', label: 'Needs Review' },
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
  searchParams: Promise<Record<string, string | undefined>>
}) {
  await requireAppAccess({ module: 'delivery', permission: 'delivery.view' })
  const { orgId } = await requireProjectsContext()
  const params = await searchParams
  const tab = parseTab(params.tab)
  const query = {
    limit: 100,
    q: params.q || undefined,
    provider: params.provider || undefined,
    organization: params.organization || undefined,
    family: params.family || undefined,
    lifecycle: params.lifecycle || undefined,
    kind: params.kind || undefined,
    status: params.status || undefined,
    capability: params.capability || undefined,
    supportsReasoning: params.reasoning
      ? params.reasoning === 'true'
      : undefined,
    startingAfter: params.startingAfter || undefined,
  }
  const search = new URLSearchParams(
    Object.entries(params).filter(
      (entry): entry is [string, string] => entry[1] !== undefined
    )
  ).toString()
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
      <form
        action="/delivery/ai-catalog"
        className="flex flex-wrap gap-3 text-xs"
      >
        <input type="hidden" name="tab" value={tab} />
        <label>
          Search{' '}
          <input
            name="q"
            defaultValue={params.q}
            className="border-line rounded border p-2"
          />
        </label>
        {tab === 'models' ? (
          <>
            <label>
              Provider{' '}
              <input
                name="provider"
                defaultValue={params.provider}
                className="border-line rounded border p-2"
              />
            </label>
            <label>
              Developer{' '}
              <input
                name="organization"
                defaultValue={params.organization}
                className="border-line rounded border p-2"
              />
            </label>
            <label>
              Family{' '}
              <input
                name="family"
                defaultValue={params.family}
                className="border-line rounded border p-2"
              />
            </label>
            <label>
              Lifecycle{' '}
              <input
                name="lifecycle"
                defaultValue={params.lifecycle}
                className="border-line rounded border p-2"
              />
            </label>
            <label>
              Reasoning{' '}
              <select name="reasoning" defaultValue={params.reasoning ?? ''}>
                <option value="">Any</option>
                <option value="true">Supported</option>
                <option value="false">Not reported as supported</option>
              </select>
            </label>
          </>
        ) : tab === 'harnesses' ? (
          <>
            <label>
              Organization{' '}
              <input
                name="organization"
                defaultValue={params.organization}
                className="border-line rounded border p-2"
              />
            </label>
            <label>
              Kind{' '}
              <input
                name="kind"
                defaultValue={params.kind}
                className="border-line rounded border p-2"
              />
            </label>
            <label>
              Status{' '}
              <input
                name="status"
                defaultValue={params.status}
                className="border-line rounded border p-2"
              />
            </label>
            <label>
              Capability{' '}
              <input
                name="capability"
                defaultValue={params.capability}
                className="border-line rounded border p-2"
              />
            </label>
          </>
        ) : null}
        <button type="submit">Apply filters</button>
      </form>
      <ProjectsCard>
        <Suspense fallback={<ProjectsSkeleton className="h-24" />}>
          {tab === 'models' ? (
            <CatalogModelsData orgId={orgId} query={query} search={search} />
          ) : tab === 'harnesses' ? (
            <CatalogHarnessesData orgId={orgId} query={query} search={search} />
          ) : tab === 'providers' ? (
            <CatalogProvidersData orgId={orgId} query={query} search={search} />
          ) : tab === 'routes' ? (
            <CatalogRoutesData orgId={orgId} query={query} search={search} />
          ) : tab === 'review' ? (
            <CatalogReviewData orgId={orgId} query={query} search={search} />
          ) : (
            <CatalogOrganizationsData
              orgId={orgId}
              query={query}
              search={search}
            />
          )}
        </Suspense>
      </ProjectsCard>
    </div>
  )
}
