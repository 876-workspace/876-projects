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
import { buildActiveFilterChips } from '@/components/patterns/filter-chips'
import {
  ActiveFilterChips,
  UrlFilterMenu,
  UrlSearchControl,
  type UrlFilterField,
} from '@/components/patterns/list-filter-menu'
import {
  RecordCollectionFooter,
  RecordCollectionViews,
  RecordViewControls,
} from '@/features/projects/components/record-collection-views'
import { readRecordView } from '@/features/projects/components/record-view-query'
import { Callout } from '@/design-system/data/callout'
import { Card, CardContent, CardFooter } from '@/design-system/data/card'
import { newAction } from '@/design-system/adaptive/actions/projects-common-actions'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { Page, PageBack, PageTitle } from '@/design-system/layout/page'
import { buttonVariants } from '@/design-system/primitives/button'

export const metadata = { title: 'Records' }

type Props = {
  params: Promise<{ moduleKey: string }>
  searchParams: Promise<{
    status?: string
    q?: string
    [key: string]: string | string[] | undefined
  }>
}

export default async function ModuleRecordsPage({
  params,
  searchParams,
}: Props) {
  const access = await requireAppAccess({
    module: 'custom-data',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { moduleKey } = await params
  const filters = await searchParams

  const roleKeys = callerRoleKeys(access.permissions)
  const loaded = await loadModuleBundle(orgId, roleKeys, moduleKey)
  if (loaded.status === 'not-found') notFound()
  if (loaded.status === 'error') {
    return (
      <Page>
        <Callout
          tone="negative"
          role="alert"
          label="Records could not be loaded"
        >
          {loaded.error.message}
        </Callout>
      </Page>
    )
  }

  const { bundle } = loaded
  const config = readRecordView(filters, bundle.fields)
  const records = await serviceWithRoleKeys(roleKeys, { attestPerson: true }).customModules.listRecords(
    orgId,
    bundle.module.id,
    {
      ...(config.status ? { status: config.status } : {}),
      ...(config.q ? { q: config.q } : {}),
      ...(config.sort !== 'newest' ? { sort: config.sort } : {}),
      ...(config.after ? { startingAfter: config.after } : {}),
      ...(config.before ? { endingBefore: config.before } : {}),
    }
  )

  const base = `/m/${encodeURIComponent(bundle.module.key)}`
  const filterFields: UrlFilterField[] = [
    {
      kind: 'select',
      paramKey: 'status',
      label: 'Status',
      defaultValue: '',
      options: [
        { value: '', label: 'All statuses' },
        ...bundle.statuses.map((status) => ({
          value: status.key,
          label: status.label,
        })),
      ],
    },
  ]
  const { chips, clearHref } = buildActiveFilterChips(
    base,
    filters,
    filterFields
  )
  const rows = records.data?.data ?? []
  const collection = {
    config, filters,
    records: rows.map(toUiRecord),
    statuses: bundle.statuses,
    fields: bundle.fields,
    hrefBase: base,
    collectionPath: base,
    hasMore: records.data?.has_more ?? false,
    totalCount: records.data?.total_count,
  }

  return (
    <Page>
      <PageBack href="/" label="Home" />
      <PageHeader.Root>
        <PageHeader.Title>
          <PageTitle>{bundle.module.pluralName}</PageTitle>
        </PageHeader.Title>
        <PageHeader.Actions actions={[newAction('m', `${base}/new`, `New ${bundle.module.singularName}`)]} />
        <PageHeader.Controls>
          {
          <UrlSearchControl
            basePath={base}
            initialValue={config.q ?? ''}
            placeholder="Search records"
          />
        }
          {
          <>
            <UrlFilterMenu
              basePath={base}
              fields={filterFields}
              values={{ status: config.status ?? '' }}
            />
            <RecordViewControls {...collection} />
            <Link
              href={`${base}/reports`}
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              Reports
            </Link>
          </>
        }
          {
          chips.length > 0 ? (
            <ActiveFilterChips chips={chips} clearHref={clearHref} />
          ) : undefined
        }
        </PageHeader.Controls>
      </PageHeader.Root>

      {records.error ? (
        <div className="mb-4">
          <Callout
            tone="negative"
            role="alert"
            label="Records could not be loaded"
          >
            {records.error.message}
          </Callout>
        </div>
      ) : null}

      <Card aria-label={bundle.module.pluralName} className="py-2">
        <CardContent className="px-0">
          <RecordCollectionViews {...collection} />
        </CardContent>
        <CardFooter className="text-fg-muted text-caption flex-wrap gap-2 pb-2">
          <RecordCollectionFooter {...collection} />
        </CardFooter>
      </Card>
    </Page>
  )
}
