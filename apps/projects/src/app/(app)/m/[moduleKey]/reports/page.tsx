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
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

export const metadata = { title: 'Module report' }

type Props = { params: Promise<{ moduleKey: string }> }

export default async function ModuleReportPage({ params }: Props) {
  const access = await requireAppAccess({
    module: 'projects',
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
        <ProjectsNotice
          title="The report could not be loaded"
          description={loaded.error.message}
        />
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
      <div className="flex max-w-3xl flex-col gap-8">
        <section aria-label="By status" className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-fg text-[13px] font-medium">By status</h2>
            <CsvExportLink
              href={moduleReportCsvHref(bundle.module.id, 'by-status')}
              download={`${bundle.module.key}-by-status.csv`}
            />
          </div>
          {byStatus.error ? (
            <ProjectsNotice
              title="The status report could not be loaded"
              description={byStatus.error.message}
            />
          ) : (
            <ul className="border-line divide-line divide-y border-y">
              {(byStatus.data?.byStatus ?? []).map((row) => (
                <li
                  key={row.key}
                  className="flex items-baseline justify-between gap-3 py-2 text-[12.5px]"
                >
                  <span className="text-fg font-medium">{row.label}</span>
                  <span className="text-fg tabular-nums">{row.count}</span>
                </li>
              ))}
              <li className="flex items-baseline justify-between gap-3 py-2 text-[12.5px] font-medium">
                <span className="text-fg">Total</span>
                <span className="text-fg tabular-nums">
                  {byStatus.data?.total ?? 0}
                </span>
              </li>
            </ul>
          )}
        </section>
        <section aria-label="Created" className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-fg text-[13px] font-medium">Created</h2>
            <CsvExportLink
              href={moduleReportCsvHref(bundle.module.id, 'created')}
              download={`${bundle.module.key}-created.csv`}
            />
          </div>
          {created.error ? (
            <ProjectsNotice
              title="The created report could not be loaded"
              description={created.error.message}
            />
          ) : (
            <ul className="border-line divide-line divide-y border-y">
              {(created.data?.perDay ?? []).map((row) => (
                <li
                  key={row.day}
                  className="flex items-baseline justify-between gap-3 py-2 text-[12.5px]"
                >
                  <span className="text-fg font-medium">{row.day}</span>
                  <span className="text-fg tabular-nums">{row.count}</span>
                </li>
              ))}
              <li className="flex items-baseline justify-between gap-3 py-2 text-[12.5px] font-medium">
                <span className="text-fg">Total</span>
                <span className="text-fg tabular-nums">
                  {created.data?.total ?? 0}
                </span>
              </li>
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}
