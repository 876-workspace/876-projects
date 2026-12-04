import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { projectsReportRegistry } from '@876/projects/reports'

import { redirectToHostedPage } from '@/app-host/hosted-redirect'
import { Page } from '@/design-system/layout/page'
import { ReportBreadcrumb } from '@/features/reports/components/report-breadcrumb'
import { ReportViewerData } from '@/features/reports/viewer/report-viewer-data'
import { ReportViewerSkeleton } from '@/features/reports/viewer/report-viewer-skeleton'
import type { SearchParams } from '@/features/reports/viewer/url-state'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'

type Props = {
  params: Promise<{ key: string }>
  searchParams: Promise<SearchParams>
}

export async function generateMetadata({
  params,
}: Pick<Props, 'params'>): Promise<Metadata> {
  const { key } = await params
  return { title: projectsReportRegistry.get(key)?.name ?? 'Report' }
}

export default async function ReportPage({ params, searchParams }: Props) {
  const { key } = await params
  const query = await searchParams
  if (key === 'budget-variance')
    redirectToHostedPage('/reports/budget-variance', { searchParams: query })
  // The definition's own modules and permission decide the unavailable state.
  const access = await requireAppAccess({ module: 'reports' })
  const { orgId, userId } = await requireProjectsContext()
  const definition = projectsReportRegistry.get(key)
  if (!definition) notFound()

  return (
    <Page>
      <ReportBreadcrumb current={definition.name} />
      <Suspense fallback={<ReportViewerSkeleton />}>
        <ReportViewerData
          orgId={orgId}
          userId={userId}
          access={access}
          definition={definition}
          searchParams={query}
        />
      </Suspense>
    </Page>
  )
}
