import type { Metadata } from 'next'
import { Suspense, type ReactNode } from 'react'

import { DeployedReportView } from '@/features/reports/components/deployed-report-view'
import { ReportLinks } from '@/features/reports/components/report-links'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { resolvePeriod } from '@/lib/period'
import { Callout } from '@/design-system/data/callout'
import { ResourceToolbar } from '@/design-system/data/resource-toolbar'
import { Skeleton } from '@/design-system/data/skeleton'
import { Page } from '@/design-system/layout/page'

export const metadata: Metadata = { title: "What's deployed" }

type Props = {
  searchParams: Promise<{ from?: string; to?: string }>
}

const DESCRIPTION = 'Current production and staging deployments across units.'

async function DeployedReportData({
  orgId,
  defaultFromDate,
  defaultToDate,
  subnav,
}: {
  orgId: string
  defaultFromDate: string
  defaultToDate: string
  subnav: ReactNode
}) {
  const [currentResult, projectsResult] = await Promise.all([
    projects.deployments.current(orgId),
    projects.projects.list(orgId, { limit: 100 }),
  ])

  if (currentResult.error)
    return (
      <>
        <ResourceToolbar title="What's deployed" description={DESCRIPTION} />
        <div className="flex flex-col gap-5">
          {subnav}
          <Callout
            tone="negative"
            role="alert"
            label="Current deployments could not be loaded"
          >
            {currentResult.error.message}
          </Callout>
        </div>
      </>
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
      title="What's deployed"
      description={DESCRIPTION}
      subnav={subnav}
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
  const subnav = <ReportLinks current="deployed" period={period} />

  return (
    <Page>
      <Suspense
        fallback={
          <>
            <ResourceToolbar
              title="What's deployed"
              description={DESCRIPTION}
            />
            <div className="flex flex-col gap-5">
              {subnav}
              <Skeleton className="h-64" />
            </div>
          </>
        }
      >
        <DeployedReportData
          orgId={orgId}
          defaultFromDate={defaultFromDate}
          defaultToDate={defaultToDate}
          subnav={subnav}
        />
      </Suspense>
    </Page>
  )
}
