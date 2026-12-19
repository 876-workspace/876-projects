import type { Metadata } from 'next'
import { Suspense, type ReactNode } from 'react'

import { DeployedReportView } from '@/features/reports/components/deployed-report-view'
import { ReportBreadcrumb } from '@/features/reports/components/report-breadcrumb'
import { ReportPeriodNav } from '@/features/reports/components/report-period-nav'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { resolvePeriod } from '@/lib/period'
import type { ReportPeriod } from '@/types/reporting'
import { Callout } from '@/design-system/data/callout'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { Skeleton } from '@/design-system/data/skeleton'
import { Page, PageTitle } from '@/design-system/layout/page'

export const metadata: Metadata = { title: "What's deployed" }

type Props = {
  searchParams: Promise<{ from?: string; to?: string }>
}

const DESCRIPTION = 'Current production and staging deployments across units.'

async function DeployedReportData({
  orgId,
  period,
  defaultFromDate,
  defaultToDate,
  periodNav,
}: {
  orgId: string
  period: ReportPeriod
  defaultFromDate: string
  defaultToDate: string
  periodNav: ReactNode
}) {
  const [currentResult, projectsResult] = await Promise.all([
    projects.deployments.current(orgId),
    projects.projects.list(orgId, { limit: 100 }),
  ])

  if (currentResult.error)
    return (
      <>
        <PageHeader.Root>
          <PageHeader.Title>
            <PageTitle>{"What's deployed"}</PageTitle>
            <p className="sr-only">{DESCRIPTION}</p>
          </PageHeader.Title>
          <PageHeader.Controls>
            {periodNav}
          </PageHeader.Controls>
        </PageHeader.Root>
        <div className="flex flex-col gap-5">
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
      period={period}
      defaultFromDate={defaultFromDate}
      defaultToDate={defaultToDate}
      title="What's deployed"
      description={DESCRIPTION}
      periodNav={periodNav}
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
  const periodNav = (
    <ReportPeriodNav
      basePath="/reports/deployed"
      from={period.from}
      to={period.to}
    />
  )

  return (
    <Page>
      <ReportBreadcrumb current="What's deployed" />
      <Suspense
        fallback={
          <>
            <PageHeader.Root>
              <PageHeader.Title>
                <PageTitle>{"What's deployed"}</PageTitle>
                <p className="sr-only">{DESCRIPTION}</p>
              </PageHeader.Title>
              <PageHeader.Controls>
                {periodNav}
              </PageHeader.Controls>
            </PageHeader.Root>
            <div className="flex flex-col gap-5">
              <Skeleton className="h-64" />
            </div>
          </>
        }
      >
        <DeployedReportData
          orgId={orgId}
          period={period}
          defaultFromDate={defaultFromDate}
          defaultToDate={defaultToDate}
          periodNav={periodNav}
        />
      </Suspense>
    </Page>
  )
}
