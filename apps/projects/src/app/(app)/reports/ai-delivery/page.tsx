import { ResourceToolbar } from '@876/ui/resource-toolbar'
import type { Metadata } from 'next'
import { Suspense } from 'react'

import {
  AiDeliveryOverviewData,
  AiDeliveryUsageData,
  AiDeliveryOrchestrationData,
  AiDeliveryRetriesData,
  AiDeliveryOutcomesData,
} from '@/features/reports/components/ai-delivery-data'
import { AiDeliveryFilters } from '@/features/reports/components/ai-delivery-filters'
import { AppError } from '@876/ui/app-error'
import { aiDeliveryProjectSchema } from '@/types/reporting'
import { ReportLinks } from '@/features/reports/components/report-links'
import { ReportPeriodNav } from '@876/projects-ui/reports/report-period-nav'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { resolvePeriod } from '@/lib/period'

export const metadata: Metadata = { title: 'AI Delivery analytics' }

type Props = {
  searchParams: Promise<{ from?: string; to?: string; projectId?: string }>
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
      <AppError
        title="Invalid project filter"
        error={{
          code: 'projects/invalid-request',
          message: 'Choose a valid project.',
        }}
      />
    )
  const period = {
    ...resolvePeriod(query),
    ...(project.data ? { projectId: project.data } : {}),
  }

  return (
    <div className="px-4 pt-5 pb-8 sm:px-6 lg:px-8">
      <ResourceToolbar title="AI Delivery" refresh />

      <div className="space-y-6">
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
        <Suspense fallback={<div className="876-card h-16 animate-pulse" />}>
          <AiDeliveryFilters orgId={orgId} period={period} />
        </Suspense>

        <p className="text-muted-foreground text-sm">
          Executions and runs are counted by creation time; reports by
          submission time. Outcomes show their current state. Retry counts
          describe repeated attempts, not quality.
        </p>
        {(
          [
            [AiDeliveryOverviewData, 'Overview'],
            [AiDeliveryOrchestrationData, 'Orchestration'],
            [AiDeliveryRetriesData, 'Retries'],
            [AiDeliveryOutcomesData, 'Outcomes'],
          ] as const
        ).map(([Data, title]) => (
          <Suspense
            key={title}
            fallback={
              <section className="space-y-3">
                <h2 className="text-base font-semibold">{title}</h2>
                <div className="876-card h-32 animate-pulse" />
              </section>
            }
          >
            <Data orgId={orgId} period={period} />
          </Suspense>
        ))}
        {(['model', 'provider', 'harness', 'route'] as const).map(
          (dimension) => (
            <Suspense
              key={dimension}
              fallback={
                <section className="space-y-3">
                  <h2 className="text-base font-semibold">
                    Usage by {dimension}
                  </h2>
                  <div className="876-card h-32 animate-pulse" />
                </section>
              }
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
