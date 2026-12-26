import type { Metadata } from 'next'
import { Suspense } from 'react'

import { DeprecationBannerData } from '@/ai/catalog/deprecation-banner-data'
import { AiDeliveryCostDashboardData } from '@/features/reports/components/ai-delivery-cost-data'
import {
  AiDeliveryBreakdownData,
  AiDeliveryHeadlineData,
  AiDeliveryOverviewData,
  AiDeliveryOrchestrationData,
  AiDeliveryRetriesData,
  AiDeliveryResultsData,
} from '@/features/reports/components/ai-delivery-data'
import { AiDeliveryFilters } from '@/features/reports/components/ai-delivery-filters'
import { ReportBreadcrumb } from '@/features/reports/components/report-breadcrumb'
import { ReportPeriodNav } from '@/features/reports/components/report-period-nav'
import {
  aiDeliveryBreakdownSchema,
  aiDeliveryFilterKeySchema,
  aiDeliveryProjectSchema,
} from '@/types/reporting'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { canAccessModule, hasAccessFeature } from '@/lib/auth/access-context'
import { AGENTS_FLAG } from '@/lib/features'
import { resolvePeriod } from '@/lib/period'
import { Callout } from '@/design-system/data/callout'
import { DashboardTileSkeleton } from '@/design-system/data/dashboard-tile'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { Skeleton } from '@/design-system/data/skeleton'
import { Page, PageTitle } from '@/design-system/layout/page'

export const metadata: Metadata = { title: 'AI runs analytics' }

type Props = {
  searchParams: Promise<{
    from?: string
    to?: string
    projectId?: string
    breakdown?: string
    developer?: string
    family?: string
    model?: string
    effort?: string
  }>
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
  const access = await requireAppAccess({
    module: 'delivery',
    permission: 'delivery.view',
  })
  const { orgId } = await requireProjectsContext()
  const query = await searchParams
  const project = aiDeliveryProjectSchema
    .optional()
    .safeParse(query.projectId || undefined)
  if (!project.success)
    return (
      <Page>
        <ReportBreadcrumb current="AI runs" />
        <PageHeader.Root>
          <PageHeader.Title>
            <PageTitle>AI runs</PageTitle>
          </PageHeader.Title>
        </PageHeader.Root>
        <Callout tone="negative" role="alert" label="Invalid project filter">
          Choose a valid project.
        </Callout>
      </Page>
    )
  const breakdownParsed = aiDeliveryBreakdownSchema
    .optional()
    .safeParse(query.breakdown || undefined)
  const developerParsed = aiDeliveryFilterKeySchema
    .optional()
    .safeParse(query.developer || undefined)
  const familyParsed = aiDeliveryFilterKeySchema
    .optional()
    .safeParse(query.family || undefined)
  const modelParsed = aiDeliveryFilterKeySchema
    .optional()
    .safeParse(query.model || undefined)
  const effortParsed = aiDeliveryFilterKeySchema
    .optional()
    .safeParse(query.effort || undefined)

  const period = {
    ...resolvePeriod(query),
    ...(project.data ? { projectId: project.data } : {}),
  }
  const drillPeriod = {
    ...period,
    ...(developerParsed.success && developerParsed.data
      ? { developer: developerParsed.data }
      : {}),
    ...(familyParsed.success && familyParsed.data
      ? { family: familyParsed.data }
      : {}),
    ...(modelParsed.success && modelParsed.data
      ? { model: modelParsed.data }
      : {}),
    ...(effortParsed.success && effortParsed.data
      ? { effort: effortParsed.data }
      : {}),
  }
  const breakdown = breakdownParsed.success ? breakdownParsed.data : undefined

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
      <ReportBreadcrumb current="AI runs" />
      <Suspense
        fallback={
          <PageHeader.Root>
            <PageHeader.Title>
              <PageTitle>AI runs</PageTitle>
              <p className="sr-only">Execution, orchestration, and result analytics for the selected period.</p>
            </PageHeader.Title>
            <PageHeader.Controls>
              {periodNav}
            </PageHeader.Controls>
          </PageHeader.Root>
        }
      >
        <AiDeliveryFilters
          orgId={orgId}
          period={period}
          periodNav={periodNav}
        />
      </Suspense>

      <div className="flex flex-col gap-5">
        <Suspense fallback={null}>
          <DeprecationBannerData orgId={orgId} />
        </Suspense>

        <p className="text-fg-muted text-small">
          Executions and runs are counted by creation time; reports by
          submission time. {'Result'}s show their current state. Retry counts
          describe repeated attempts, not quality.
        </p>

        <Suspense fallback={<SectionSkeleton title="Headline metrics" />}>
          <AiDeliveryHeadlineData orgId={orgId} period={period} />
        </Suspense>

        <Suspense fallback={<SectionSkeleton title="AI usage breakdown" />}>
          <AiDeliveryBreakdownData
            orgId={orgId}
            period={drillPeriod}
            breakdown={breakdown}
          />
        </Suspense>

        <Suspense fallback={<SectionSkeleton title="Overview" />}>
          <AiDeliveryOverviewData orgId={orgId} period={period} />
        </Suspense>

        <Suspense fallback={<DashboardTileSkeleton title="Daily AI usage" />}>
          <AiDeliveryCostDashboardData
            orgId={orgId}
            period={period}
            historyIsOffered={
              canAccessModule(access, 'usage-dashboards') &&
              hasAccessFeature(access, AGENTS_FLAG)
            }
          />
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
      </div>
    </Page>
  )
}
