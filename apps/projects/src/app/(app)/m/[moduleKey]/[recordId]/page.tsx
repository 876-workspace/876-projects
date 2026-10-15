import Link from 'next/link'
import { notFound } from 'next/navigation'

import { CsvExportLink } from '@/features/reports/components/csv-export-link'
import { callerRoleKeys } from '@/lib/custom-modules/module-access'
import { loadModuleBundle } from '@/lib/custom-modules/record-pages'
import {
  moduleReportCsvHref,
  toUiRecord,
} from '@/lib/custom-modules/record-form-helpers'
import { serviceWithRoleKeys } from '@/lib/custom-modules/service-with-roles'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsRecordSummary } from '@/features/projects/components/record-summary'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

export const metadata = { title: 'Record' }

type Props = { params: Promise<{ moduleKey: string; recordId: string }> }

export default async function RecordDetailPage({ params }: Props) {
  const access = await requireAppAccess({
    module: 'custom-data',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { moduleKey, recordId } = await params

  const roleKeys = callerRoleKeys(access.permissions)
  const loaded = await loadModuleBundle(orgId, roleKeys, moduleKey)
  if (loaded.status === 'not-found') notFound()
  if (loaded.status === 'error') {
    return (
      <div className="projects-page">
        <ProjectsNotice
          title="The record could not be loaded"
          description={loaded.error.message}
        />
      </div>
    )
  }

  const { bundle } = loaded
  const service = serviceWithRoleKeys(roleKeys).customModules
  const [record, links] = await Promise.all([
    service.retrieveRecord(
      orgId,
      bundle.module.id,
      decodeURIComponent(recordId)
    ),
    service.listLinks(orgId, bundle.module.id, decodeURIComponent(recordId)),
  ])

  if (record.error?.code === 'projects/custom-record-not-found') notFound()
  if (record.error || !record.data) {
    return (
      <div className="projects-page">
        <ProjectsNotice
          title="The record could not be loaded"
          description={
            record.error?.message ?? 'The record could not be loaded.'
          }
        />
      </div>
    )
  }

  const base = `/m/${encodeURIComponent(bundle.module.key)}`
  const uiRecord = toUiRecord(record.data)

  return (
    <div className="projects-page">
      <p className="projects-eyebrow">
        <Link href={base} className="hover:text-fg">
          {bundle.module.pluralName}
        </Link>
      </p>
      <ProjectsPageHeader
        title={record.data.title}
        actions={
          <ProjectsButton
            size="sm"
            href={`${base}/${encodeURIComponent(record.data.id)}/edit`}
          >
            Edit
          </ProjectsButton>
        }
      />
      <div className="flex max-w-3xl flex-col gap-8">
        <ProjectsRecordSummary
          record={uiRecord}
          statuses={bundle.statuses}
          fields={bundle.fields.map((field) => ({
            fieldKey: field.key,
            label: field.label,
          }))}
        />
        {links.error ? (
          <ProjectsNotice
            title="Links could not be loaded"
            description={links.error.message}
          />
        ) : (
          <ProjectsTableCard
            title="Links"
            footer={`${(links.data?.data ?? []).length} links in this view`}
          >
            {(links.data?.data ?? []).length === 0 ? (
              <p className="text-fg-muted py-12 text-center text-[12.5px]">
                No links yet. Link this record to work items, projects, or other
                records.
              </p>
            ) : (
              <ul className="divide-line divide-y">
                {(links.data?.data ?? []).map((link) => (
                  <li
                    key={link.id}
                    className="flex items-baseline justify-between gap-3 py-2 text-[12.5px]"
                  >
                    <span className="text-fg font-medium">{link.relation}</span>
                    <span className="text-fg-muted text-[11.5px]">
                      {link.targetType} · {link.targetId}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </ProjectsTableCard>
        )}
        <CsvExportLink
          href={moduleReportCsvHref(bundle.module.id, 'by-status')}
          download={`${bundle.module.key}-by-status.csv`}
        />
      </div>
    </div>
  )
}
