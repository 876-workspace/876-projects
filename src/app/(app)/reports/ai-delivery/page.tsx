import type { Metadata } from 'next'
import { Suspense } from 'react'

import { AiDeliveryCostDashboardData } from '@/features/reports/components/ai-delivery-cost-data'
import {
  AiDeliveryOverviewData,
  AiDeliveryUsageData,
  AiDeliveryOrchestrationData,
  AiDeliveryRetriesData,
  AiDeliveryResultsData,
} from '@/features/reports/components/ai-delivery-data'
import { AiDeliveryFilters } from '@/features/reports/components/ai-delivery-filters'
import { ReportBreadcrumb } from '@/features/reports/components/report-breadcrumb'
import { ReportLinks } from '@/features/reports/components/report-links'
import { ReportPeriodNav } from '@/features/reports/components/report-period-nav'
import { aiDeliveryProjectSchema } from '@/types/reporting'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { resolvePeriod } from '@/lib/period'
import { Callout } from '@/design-system/data/callout'
import { DashboardTileSkeleton } from '@/design-system/data/dashboard-tile'
import { ResourceToolbar } from '@/design-system/data/resource-toolbar'
import { Skeleton } from '@/design-system/data/skeleton'
import { Page } from '@/design-system/layout/page'

export const metadata: Metadata = { title: 'AI runs analytics' }

type Props = {
  searchParams: Promise<{ from?: string; to?: string; projectId?: string }>
}

function SectionSkeleton({ title }: { title: string }) {
  return (
    <section className="flex flex-col gap-3" aria-label={`Loading ${title}`}>
      <h2 className="text-fg text-small font-medium">{title}</h2>
      <Skeleton className="h-32" />
    </section>
  )
}

export default async function AiDeliveryPage({ searchParams }: Props) {
  await requireAppAccess({ module: 'delivery', permission: 'delivery.view' })
  const { orgId } = await requireProjectsContext()
  const query = await searchParams
  const project = aiDeliveryProjectSchema
    .optional()
    .safeParse(query.projectId || undefined)
  if (!project.success)
    return (
      <Page>
        <ReportBreadcrumb current="AI runs" />
        <ResourceToolbar title="AI runs" />
        <Callout tone="negative" role="alert" label="Invalid project filter">
          Choose a valid project.
        </Callout>
      </Page>
    )
  const period = {
    ...resolvePeriod(query),
    ...(project.data ? { projectId: project.data } : {}),
  }

  const periodNav = (
    <ReportPeriodNav
      basePath={
        project.data
          ? `/reports/ai-delivery?projectId=${encodeURIComponent(project.data)}`
          : '/reports/ai-delivery'
      }
      from={period.from}
      to={period.to}
    />
  )

  return (
    <Page>
      <ReportBreadcrumb current="AI runs" period={period} />
      <Suspense
        fallback={
          <ResourceToolbar
            title="AI runs"
            description="Execution, orchestration, and result analytics for the selected period."
            controls={periodNav}
          />
        }
      >
        <AiDeliveryFilters
          orgId={orgId}
          period={period}
          periodNav={periodNav}
        />
      </Suspense>

      <div className="flex flex-col gap-5">
        <ReportLinks
          current="ai-delivery"
          period={period}
          projectId={period.projectId}
        />

        <p className="text-fg-muted text-small">
          Executions and runs are counted by creation time; reports by
          submission time. {'Result'}s show their current state. Retry counts
          describe repeated attempts, not quality.
        </p>

        <Suspense fallback={<SectionSkeleton title="Overview" />}>
          <AiDeliveryOverviewData orgId={orgId} period={period} />
        </Suspense>

        <Suspense fallback={<DashboardTileSkeleton title="Daily AI usage" />}>
          <AiDeliveryCostDashboardData orgId={orgId} period={period} />
        </Suspense>

        {(
          [
            [AiDeliveryOrchestrationData, 'Orchestration'],
            [AiDeliveryRetriesData, 'Retries'],
          ] as const
        ).map(([Data, title]) => (
          <Suspense key={title} fallback={<SectionSkeleton title={title} />}>
            <Data orgId={orgId} period={period} />
          </Suspense>
        ))}
        <Suspense fallback={<SectionSkeleton title={`${'Result'}s`} />}>
          <AiDeliveryResultsData orgId={orgId} period={period} />
        </Suspense>
        {(['model', 'provider', 'harness', 'route'] as const).map(
          (dimension) => (
            <Suspense
              key={dimension}
              fallback={<SectionSkeleton title={`Usage by ${dimension}`} />}
            >
              <AiDeliveryUsageData
                orgId={orgId}
                period={period}
                dimension={dimension}
              />
            </Suspense>
          )
        )}
      </div>
    </Page>
  )
}
