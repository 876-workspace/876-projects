import type { Metadata } from 'next'
import { Suspense } from 'react'

import { TemplatesData } from '@/features/templates/components/templates-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { DataTableSkeleton } from '@/design-system/data/data-table-skeleton'

export const metadata: Metadata = { title: 'Templates' }

const COLUMNS = [
  'Template',
  'Scope',
  'Key',
  'Version',
  'Counts',
  'Updated',
].map((label) => ({ label }))

export default async function TemplatesSettingsPage() {
  await requireAppAccess({ module: 'projects', permission: 'projects.view' })
  const { orgId } = await requireProjectsContext()

  return (
    <div className="flex min-w-0 flex-col">
      <Suspense
        fallback={<DataTableSkeleton columns={COLUMNS} surface="page" />}
      >
        <TemplatesData orgId={orgId} />
      </Suspense>
    </div>
  )
}
