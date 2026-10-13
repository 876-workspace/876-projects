import type { Metadata } from 'next'
import { Suspense } from 'react'

import {
  AiDeliveryOverviewData,
  AiDeliveryUsageData,
  AiDeliveryOrchestrationData,
  AiDeliveryRetriesData,
  AiDeliveryResultsData,
} from '@/features/reports/components/ai-delivery-data'
import { AiDeliveryFilters } from '@/features/reports/components/ai-delivery-filters'
import { aiDeliveryProjectSchema } from '@/types/reporting'
import { ReportLinks } from '@/features/reports/components/report-links'
import { ReportPeriodNav } from '@/features/reports/components/report-period-nav'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { resolvePeriod } from '@/lib/period'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

export const metadata: Metadata = { title: 'AI Delivery analytics' }

type Props = {
  searchParams: Promise<{ from?: string; to?: string; projectId?: string }>
}

function SectionSkeleton({ title }: { title: string }) {
  return (
    <section className="flex flex-col gap-3" aria-label={`Loading ${title}`}>
      <h2 className="text-fg text-[13.5px] font-medium">{title}</h2>
      <ProjectsSkeleton className="h-32" />
    </section>
  )
}

export default async function AiDeliveryPage({ searchParams }: Props) {
  await requireAppAccess({ module: 'delivery', permission: 'delivery.view' })
  const { orgId, userId } = await requireProjectsContext()
  const query = await searchParams
  const project = aiDeliveryProjectSchema
    .optional()
    .safeParse(query.projectId || undefined)
  if (!project.success)
    return (
      <div className="projects-page">
        <ProjectsPageHeader title="AI Delivery" />
        <ProjectsNotice
          title="Invalid project filter"
          description="Choose a valid project."
        />
      </div>
    )
  const period = {
    ...resolvePeriod(query),
    ...(project.data ? { projectId: project.data } : {}),
  }

  return (
    <div className="projects-page">
      <ProjectsPageHeader
        title="AI Delivery"
        description={`Execution, orchestration, and ${'Result'.toLowerCase()} analytics for the selected period.`}
      />

      <div className="flex flex-col gap-5">
        <ReportPeriodNav
          basePath={
            project.data
              ? `/reports/ai-delivery?projectId=${encodeURIComponent(project.data)}`
              : '/reports/ai-delivery'
          }
          from={period.from}
          to={period.to}
        />
        <ReportLinks
          current="ai-delivery"
          period={period}
          projectId={period.projectId}
        />
        <Suspense fallback={<ProjectsSkeleton className="h-16" />}>
          <AiDeliveryFilters orgId={orgId} period={period} />
        </Suspense>

        <p className="text-fg-muted text-[12.5px]">
          Executions and runs are counted by creation time; reports by
          submission time. {'Result'}s show their current state. Retry counts
          describe repeated attempts, not quality.
        </p>
        {(
          [
            [AiDeliveryOverviewData, 'Overview'],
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
    </div>
  )
}
