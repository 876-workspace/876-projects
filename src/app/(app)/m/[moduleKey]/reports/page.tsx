import Link from 'next/link'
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
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
import { Callout } from '@/design-system/data/callout'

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
      <div className="projects-page">
        <Callout
          tone="negative"
          role="alert"
          label="The report could not be loaded"
        >
          {loaded.error.message}
        </Callout>
      </div>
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
    <div className="projects-page">
      <p className="projects-eyebrow">
        <Link href={base} className="hover:text-fg">
          {bundle.module.pluralName}
        </Link>
      </p>
      <ProjectsPageHeader title={`${bundle.module.pluralName} report`} />
      <div className="flex min-w-0 flex-col gap-8">
        {byStatus.error ? (
          <Callout
            tone="negative"
            role="alert"
            label="The status report could not be loaded"
          >
            {byStatus.error.message}
          </Callout>
        ) : (
          <ProjectsTableCard
            title="By status"
            toolbar={
              <CsvExportLink
                href={moduleReportCsvHref(bundle.module.id, 'by-status')}
                download={`${bundle.module.key}-by-status.csv`}
              />
            }
            footer={`${byStatus.data?.total ?? 0} records in this view`}
          >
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
          </ProjectsTableCard>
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
          <ProjectsTableCard
            title="Created"
            toolbar={
              <CsvExportLink
                href={moduleReportCsvHref(bundle.module.id, 'created')}
                download={`${bundle.module.key}-created.csv`}
              />
            }
            footer={`${created.data?.total ?? 0} records in this view`}
          >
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
          </ProjectsTableCard>
        )}
      </div>
    </div>
  )
}
