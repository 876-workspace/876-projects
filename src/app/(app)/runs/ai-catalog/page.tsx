import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'

import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { QuerySearchBar } from '@/components/patterns/query-search-bar'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import {
  CatalogHarnessesData,
  CatalogModelsData,
  CatalogOrganizationsData,
  CatalogProvidersData,
  CatalogRoutesData,
  CatalogReviewData,
} from './_components/catalog-lists.js'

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
          <Link href="/runs" className="hover:text-fg">
            Runs
          </Link>
        }
        title="AI Runtime Catalogue"
      />
      <nav aria-label="Catalogue sections" className="projects-tab-rail">
        <div className="projects-tab-track">
          {TABS.map((entry) => (
            <Link
              key={entry.key}
              href={`/runs/ai-catalog?tab=${entry.key}`}
              aria-current={entry.key === tab ? 'page' : undefined}
              className="projects-tab"
            >
              {entry.label}
            </Link>
          ))}
        </div>
      </nav>
      {tab === 'models' || tab === 'harnesses' ? (
        <form
          action="/runs/ai-catalog"
          role="search"
          className="flex flex-wrap items-end gap-2.5"
        >
          <input type="hidden" name="tab" value={tab} />
          <label className="flex flex-col gap-1">
            <span className="text-fg-muted text-caption font-medium">
              Search
            </span>
            <ProjectsInput
              name="q"
              type="search"
              defaultValue={params.q}
              placeholder="Search catalogue"
            />
          </label>
          {tab === 'models' ? (
            <>
              <label className="flex flex-col gap-1">
                <span className="text-fg-muted text-caption font-medium">
                  Provider
                </span>
                <ProjectsInput
                  name="provider"
                  defaultValue={params.provider}
                  placeholder="Any"
                  className="w-36"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-fg-muted text-caption font-medium">
                  Developer
                </span>
                <ProjectsInput
                  name="organization"
                  defaultValue={params.organization}
                  placeholder="Any"
                  className="w-36"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-fg-muted text-caption font-medium">
                  Family
                </span>
                <ProjectsInput
                  name="family"
                  defaultValue={params.family}
                  placeholder="Any"
                  className="w-36"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-fg-muted text-caption font-medium">
                  Lifecycle
                </span>
                <ProjectsInput
                  name="lifecycle"
                  defaultValue={params.lifecycle}
                  placeholder="Any"
                  className="w-32"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-fg-muted text-caption font-medium">
                  Reasoning
                </span>
                <ProjectsNativeSelect
                  name="reasoning"
                  defaultValue={params.reasoning ?? ''}
                >
                  <option value="">Any</option>
                  <option value="true">Supported</option>
                  <option value="false">Not reported as supported</option>
                </ProjectsNativeSelect>
              </label>
            </>
          ) : (
            <>
              <label className="flex flex-col gap-1">
                <span className="text-fg-muted text-caption font-medium">
                  Organization
                </span>
                <ProjectsInput
                  name="organization"
                  defaultValue={params.organization}
                  placeholder="Any"
                  className="w-36"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-fg-muted text-caption font-medium">
                  Kind
                </span>
                <ProjectsInput
                  name="kind"
                  defaultValue={params.kind}
                  placeholder="Any"
                  className="w-32"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-fg-muted text-caption font-medium">
                  Status
                </span>
                <ProjectsInput
                  name="status"
                  defaultValue={params.status}
                  placeholder="Any"
                  className="w-32"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-fg-muted text-caption font-medium">
                  Capability
                </span>
                <ProjectsInput
                  name="capability"
                  defaultValue={params.capability}
                  placeholder="Any"
                  className="w-36"
                />
              </label>
            </>
          )}
          <ProjectsButton type="submit" variant="secondary">
            Apply filters
          </ProjectsButton>
        </form>
      ) : (
        <QuerySearchBar
          param="q"
          placeholder="Search catalogue"
          ariaLabel="Search catalogue"
          className="sm:max-w-xs"
        />
      )}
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
