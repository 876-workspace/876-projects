import { notFound } from 'next/navigation'

import { CsvExportLink } from '@/features/reports/components/csv-export-link'
import { callerRoleKeys } from '@/lib/custom-modules/module-access'
import { loadModuleBundle } from '@/lib/custom-modules/record-pages'
import { moduleReportCsvHref } from '@/lib/custom-modules/record-form-helpers'
import { serviceWithRoleKeys } from '@/lib/custom-modules/service-with-roles'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { Callout } from '@/design-system/data/callout'
import {
  Card,
  CardAction,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { Page, PageBack, PageTitle } from '@/design-system/layout/page'

export const metadata = { title: 'Module report' }

type Props = { params: Promise<{ moduleKey: string }> }

export default async function ModuleReportPage({ params }: Props) {
  const access = await requireAppAccess({
    module: ['reports', 'custom-data'],
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { moduleKey } = await params

  const roleKeys = callerRoleKeys(access.permissions)
  const loaded = await loadModuleBundle(orgId, roleKeys, moduleKey)
  if (loaded.status === 'not-found') notFound()
  if (loaded.status === 'error') {
    return (
      <Page>
        <Callout
          tone="negative"
          role="alert"
          label="The report could not be loaded"
        >
          {loaded.error.message}
        </Callout>
      </Page>
    )
  }

  const { bundle } = loaded
  const base = `/m/${encodeURIComponent(bundle.module.key)}`
  const service = serviceWithRoleKeys(roleKeys).customModules
  const [byStatus, created] = await Promise.all([
    service.statusReport(orgId, bundle.module.id, {}),
    service.createdReport(orgId, bundle.module.id, {}),
  ])

  return (
    <Page>
      <PageBack href={base} label={bundle.module.pluralName} />
      <PageHeader.Root>
        <PageHeader.Title>
          <PageTitle>{`${bundle.module.pluralName} report`}</PageTitle>
        </PageHeader.Title>
      </PageHeader.Root>
      <div className="flex min-w-0 flex-col gap-6">
        {byStatus.error ? (
          <Callout
            tone="negative"
            role="alert"
            label="The status report could not be loaded"
          >
            {byStatus.error.message}
          </Callout>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle role="heading" aria-level={2}>
                By status
              </CardTitle>
              <CardAction>
                <CsvExportLink
                  href={moduleReportCsvHref(bundle.module.id, 'by-status')}
                  download={`${bundle.module.key}-by-status.csv`}
                />
              </CardAction>
            </CardHeader>
            <CardContent>
              <ul className="divide-line divide-y">
                {(byStatus.data?.byStatus ?? []).map((row) => (
                  <li
                    key={row.key}
                    className="text-small flex items-baseline justify-between gap-3 py-2"
                  >
                    <span className="text-fg font-medium">{row.label}</span>
                    <span className="text-fg tabular-nums">{row.count}</span>
                  </li>
                ))}
                <li className="text-small flex items-baseline justify-between gap-3 py-2 font-medium">
                  <span className="text-fg">Total</span>
                  <span className="text-fg tabular-nums">
                    {byStatus.data?.total ?? 0}
                  </span>
                </li>
              </ul>
            </CardContent>
            <CardFooter className="text-fg-muted text-caption">
              {`${byStatus.data?.total ?? 0} records in this view`}
            </CardFooter>
          </Card>
        )}
        {created.error ? (
          <Callout
            tone="negative"
            role="alert"
            label="The created report could not be loaded"
          >
            {created.error.message}
          </Callout>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle role="heading" aria-level={2}>
                Created
              </CardTitle>
              <CardAction>
                <CsvExportLink
                  href={moduleReportCsvHref(bundle.module.id, 'created')}
                  download={`${bundle.module.key}-created.csv`}
                />
              </CardAction>
            </CardHeader>
            <CardContent>
              <ul className="divide-line divide-y">
                {(created.data?.perDay ?? []).map((row) => (
                  <li
                    key={row.day}
                    className="text-small flex items-baseline justify-between gap-3 py-2"
                  >
                    <span className="text-fg font-medium">{row.day}</span>
                    <span className="text-fg tabular-nums">{row.count}</span>
                  </li>
                ))}
                <li className="text-small flex items-baseline justify-between gap-3 py-2 font-medium">
                  <span className="text-fg">Total</span>
                  <span className="text-fg tabular-nums">
                    {created.data?.total ?? 0}
                  </span>
                </li>
              </ul>
            </CardContent>
            <CardFooter className="text-fg-muted text-caption">
              {`${created.data?.total ?? 0} records in this view`}
            </CardFooter>
          </Card>
        )}
      </div>
    </Page>
  )
}
