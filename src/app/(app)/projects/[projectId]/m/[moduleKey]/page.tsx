import type { Metadata } from 'next'
import { projectMetadata } from '@/lib/metadata/record-titles'
import Link from 'next/link'
import { notFound } from 'next/navigation'

import { callerRoleKeys } from '@/lib/custom-modules/module-access'
import { loadModuleBundle } from '@/lib/custom-modules/record-pages'
import { toUiRecord } from '@/lib/custom-modules/record-form-helpers'
import { serviceWithRoleKeys } from '@/lib/custom-modules/service-with-roles'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { QuerySearchBar } from '@/components/patterns/query-search-bar'
import { ProjectsRecordList } from '@/features/projects/components/record-list'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { buildFilterHref } from '@/components/patterns/filter-href'
import { Callout } from '@/design-system/data/callout'
import { buttonVariants } from '@/design-system/primitives/button'
import { FilterSelect } from '@/components/patterns/filter-select'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string; moduleKey: string }>
}): Promise<Metadata> {
  return projectMetadata(params, 'Records')
}

type Props = {
  params: Promise<{ projectId: string; moduleKey: string }>
  searchParams: Promise<{
    status?: string
    q?: string
    [key: string]: string | string[] | undefined
  }>
}

export default async function ProjectModuleRecordsPage({
  params,
  searchParams,
}: Props) {
  const access = await requireAppAccess({
    module: 'custom-data',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId, moduleKey } = await params
  const filters = await searchParams

  const roleKeys = callerRoleKeys(access.permissions)
  const loaded = await loadModuleBundle(orgId, roleKeys, moduleKey)
  if (loaded.status === 'not-found') notFound()
  if (loaded.status === 'error') {
    return (
      <div className="projects-page">
        <Callout
          tone="negative"
          role="alert"
          label="Records could not be loaded"
        >
          {loaded.error.message}
        </Callout>
      </div>
    )
  }

  const { bundle } = loaded
  const decodedProjectId = decodeURIComponent(projectId)
  const records = await serviceWithRoleKeys(roleKeys).customModules.listRecords(
    orgId,
    bundle.module.id,
    {
      projectId: decodedProjectId,
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.q ? { q: filters.q } : {}),
    }
  )

  const base = `/m/${encodeURIComponent(bundle.module.key)}`
  const projectModuleBase = `/projects/${encodeURIComponent(decodedProjectId)}/m/${encodeURIComponent(bundle.module.key)}`

  return (
    <div className="projects-page">
      <p className="projects-eyebrow">
        <Link
          href={`/projects/${encodeURIComponent(decodedProjectId)}`}
          className="hover:text-fg"
        >
          Project
        </Link>
      </p>
      <ProjectsPageHeader
        title={bundle.module.pluralName}
        actions={
          <>
            <Link
              href={base}
              className={buttonVariants({ variant: 'secondary' })}
            >
              All records
            </Link>
            <Link href={`${base}/new`} className={buttonVariants()}>
              New {bundle.module.singularName}
            </Link>
          </>
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        <QuerySearchBar
          param="q"
          placeholder="Search records"
          ariaLabel="Search records"
          className="min-w-0 flex-1 sm:max-w-xs"
        />
        <FilterSelect
          paramKey="status"
          defaultValue=""
          value={filters.status ?? ''}
          ariaLabel="Filter by status"
          options={[
            {
              value: '',
              label: 'All statuses',
              href: buildFilterHref(
                projectModuleBase,
                filters,
                'status',
                '',
                ''
              ),
            },
            ...bundle.statuses.map((status) => ({
              value: status.key,
              label: status.label,
              href: buildFilterHref(
                projectModuleBase,
                filters,
                'status',
                status.key,
                ''
              ),
            })),
          ]}
        />
      </div>
      {records.error ? (
        <Callout
          tone="negative"
          role="alert"
          label="Records could not be loaded"
        >
          {records.error.message}
        </Callout>
      ) : null}
      <ProjectsTableCard
        ariaLabel={bundle.module.pluralName}
        footer={`${(records.data?.data ?? []).length} ${(records.data?.data ?? []).length === 1 ? 'record' : 'records'} in this view`}
      >
        <ProjectsRecordList
          records={(records.data?.data ?? []).map(toUiRecord)}
          statuses={bundle.statuses}
          columns={bundle.fields.map((field) => ({
            fieldKey: field.key,
            label: field.label,
          }))}
          hrefBase={base}
        />
      </ProjectsTableCard>
    </div>
  )
}
