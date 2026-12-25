import type { Metadata } from 'next'

import { Page } from '@/design-system/layout/page'
import { serveListRows } from '@/features/lists/load-list'
import { ReportsList } from '@/features/lists/reports-list'
import { ReportBreadcrumb } from '@/features/reports/components/report-breadcrumb'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Execution reports' }

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function ExecutionReportsPage({ searchParams }: Props) {
  await requireAppAccess({ module: 'delivery', permission: 'delivery.view' })
  const served = await serveListRows(
    'projects.execution-reports',
    await searchParams
  )
  return (
    <Page className="min-h-full gap-3 md:gap-4">
      <ReportBreadcrumb current="Execution reports" />
      <ReportsList served={served} />
    </Page>
  )
}
