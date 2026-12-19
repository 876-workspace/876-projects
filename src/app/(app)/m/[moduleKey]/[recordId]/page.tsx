import { createElement } from 'react'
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
import { RecordAutomationButtons } from '@/features/custom-modules/record-automation-buttons'
import { canAccess, canAccessModule } from '@/lib/auth/access-context'
import { RecordDetail } from '@/design-system/adaptive/record-detail/record-detail'
import { Folder, Pencil } from '@/components/ui/icons'
import { ProjectsRecordSummary } from '@/features/projects/components/record-summary'
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { Page, PageBack } from '@/design-system/layout/page'
import { IconTile } from '@/design-system/primitives/icon-tile'
import { Callout } from '@/design-system/data/callout'

export const metadata = { title: 'Record' }

type Props = { params: Promise<{ moduleKey: string; recordId: string }> }

/** Built once at module scope: action icons travel through the phone registry. */
const EDIT_ICON = createElement(Pencil, { 'aria-hidden': true })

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
      <Page>
        <Callout
          tone="negative"
          role="alert"
          label="The record could not be loaded"
        >
          {loaded.error.message}
        </Callout>
      </Page>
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
      <Page>
        <Callout
          tone="negative"
          role="alert"
          label="The record could not be loaded"
        >
          {record.error?.message ?? 'The record could not be loaded.'}
        </Callout>
      </Page>
    )
  }

  const base = `/m/${encodeURIComponent(bundle.module.key)}`
  const uiRecord = toUiRecord(record.data)

  return (
    <Page>
      <PageBack href={base} label={bundle.module.pluralName} />
      <>
        <RecordDetail.Header
          media={
            <IconTile tone="teal" variant="solid" size="xl">
              <Folder aria-hidden="true" />
            </IconTile>
          }
          title={record.data.title}
          meta={[
            <Link key="module" href={base} className="hover:text-fg">
              {bundle.module.pluralName}
            </Link>,
            bundle.module.singularName,
          ]}
          actions={[
            {
              id: 'module-record.edit',
              kind: 'link',
              href: `${base}/${encodeURIComponent(record.data.id)}/edit`,
              label: 'Edit',
              icon: EDIT_ICON,
              placement: 'primary',
            },
          ]}
        />
      </>
      <div
        className={
          bundle.module.detailLayout
            ? 'flex max-w-6xl min-w-0 flex-col gap-8'
            : 'flex max-w-3xl flex-col gap-8'
        }
      >
        {canAccess(access, 'projects.edit') &&
        canAccessModule(access, 'automation') ? (
          <RecordAutomationButtons
            moduleId={bundle.module.id}
            recordId={record.data.id}
          />
        ) : null}
        <ProjectsRecordSummary
          record={uiRecord}
          detailLayout={bundle.module.detailLayout}
          statuses={bundle.statuses}
          fields={bundle.fields.map((field) => ({
            fieldKey: field.key,
            label: field.label,
            fieldType: field.fieldType,
          }))}
        />
        {links.error ? (
          <Callout
            tone="negative"
            role="alert"
            label="Links could not be loaded"
          >
            {links.error.message}
          </Callout>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>Links</CardTitle>
            </CardHeader>
            <CardContent>
              {(links.data?.data ?? []).length === 0 ? (
                <p className="text-fg-muted text-small py-12 text-center">
                  No links yet. Link this record to work items, projects, or
                  other records.
                </p>
              ) : (
                <ul className="divide-line divide-y">
                  {(links.data?.data ?? []).map((link) => (
                    <li
                      key={link.id}
                      className="text-small flex items-baseline justify-between gap-3 py-2"
                    >
                      <span className="text-fg font-medium">
                        {link.relation}
                      </span>
                      <span className="text-fg-muted text-caption">
                        {link.targetType} · {link.targetId}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
            <CardFooter className="text-fg-muted text-caption border-t">
              {`${(links.data?.data ?? []).length} links in this view`}
            </CardFooter>
          </Card>
        )}
        <CsvExportLink
          href={moduleReportCsvHref(bundle.module.id, 'by-status')}
          download={`${bundle.module.key}-by-status.csv`}
        />
      </div>
    </Page>
  )
}
