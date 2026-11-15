import type { Metadata } from 'next'
import { Suspense } from 'react'

import { DeployedReportView } from '@/features/reports/components/deployed-report-view'
import { ReportLinks } from '@/features/reports/components/report-links'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { resolvePeriod } from '@/lib/period'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

export const metadata: Metadata = { title: "What's deployed" }

type Props = {
  searchParams: Promise<{ from?: string; to?: string }>
}

async function DeployedReportData({
  orgId,
  defaultFromDate,
  defaultToDate,
}: {
  orgId: string
  defaultFromDate: string
  defaultToDate: string
}) {
  const [currentResult, projectsResult] = await Promise.all([
    projects.deployments.current(orgId),
    projects.projects.list(orgId, { limit: 100 }),
  ])

  if (currentResult.error)
    return (
      <ProjectsNotice
        title="Current deployments could not be loaded"
        description={currentResult.error.message}
      />
    )

  const projectNames: Record<string, string> = {}
  for (const project of projectsResult.data?.data ?? []) {
    projectNames[project.id] = project.name
  }

  return (
    <DeployedReportView
      items={currentResult.data?.items ?? []}
      projectNames={projectNames}
      defaultFromDate={defaultFromDate}
      defaultToDate={defaultToDate}
    />
  )
}

export default async function DeployedReportPage({ searchParams }: Props) {
  await requireAppAccess({
    module: ['reports', 'projects'],
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const period = resolvePeriod(await searchParams)
  const defaultFromDate = new Date(period.from * 1000)
    .toISOString()
    .slice(0, 10)
  const defaultToDate = new Date(period.to * 1000).toISOString().slice(0, 10)

  return (
    <div className="projects-page">
      <ProjectsPageHeader
        title="What's deployed"
        description="Current production and staging deployments across units."
      />
      <div className="flex flex-col gap-5">
        <ReportLinks current="deployed" period={period} />
        <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
          <DeployedReportData
            orgId={orgId}
            defaultFromDate={defaultFromDate}
            defaultToDate={defaultToDate}
          />
        </Suspense>
      </div>
    </div>
  )
}
