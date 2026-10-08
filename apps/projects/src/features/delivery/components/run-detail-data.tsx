import { Suspense } from 'react'
import { nowUnixSeconds } from '@876/core/timestamps'
import { AppError } from '@876/ui/app-error'
import { TabsContent } from '@876/ui/tabs'
import type {
  DeliveryRunDetail,
  DeliveryRunQuery,
  DeliveryRunSources,
} from '@/types/delivery-run-detail'
import { startDeliveryRun } from '../lib/load-run-detail'
import {
  DELIVERY_RUN_SECTIONS,
  RunTabs,
  RunOverviewPanel,
  RunPlanPanel,
  RunStepsPanel,
  RunTasksPanel,
  RunOrchestrationPanel,
  RunBriefsPanel,
  RunReportsPanel,
  RunDecisionsPanel,
  RunVerificationPanel,
  RunDevelopmentPanel,
  RunActivityPanel,
} from './run-detail-panels'

async function RunPanelData({
  section,
  sources,
  run,
  query,
  now,
}: {
  section: string
  sources: DeliveryRunSources
  run: DeliveryRunDetail['run']
  query: DeliveryRunQuery
  now: number
}) {
  switch (section) {
    case 'overview': {
      const [issue, project, executions, checks, criteria, reports] =
        await Promise.all([
          sources.issue,
          sources.project,
          sources.executions,
          sources.checks,
          sources.criteria,
          sources.reports,
        ])
      return (
        <RunOverviewPanel
          detail={{
            run,
            issue,
            project,
            executions,
            checks,
            criteria,
            reports,
          }}
          now={now}
        />
      )
    }
    case 'plan': {
      const [plan] = await Promise.all([sources.plan])
      return <RunPlanPanel detail={{ run, plan }} query={query} />
    }
    case 'steps': {
      const [steps] = await Promise.all([sources.steps])
      return <RunStepsPanel detail={{ steps }} />
    }
    case 'tasks': {
      const [tasks] = await Promise.all([sources.tasks])
      return <RunTasksPanel detail={{ tasks }} />
    }
    case 'orchestration': {
      const [executions, reports, checks] = await Promise.all([
        sources.executions,
        sources.reports,
        sources.checks,
      ])
      return (
        <RunOrchestrationPanel
          detail={{ executions, reports, checks }}
          now={now}
          query={query}
        />
      )
    }
    case 'briefs': {
      const [briefs] = await Promise.all([sources.briefs])
      return <RunBriefsPanel detail={{ briefs }} />
    }
    case 'reports': {
      const [reports] = await Promise.all([sources.reports])
      return <RunReportsPanel detail={{ run, reports }} query={query} />
    }
    case 'decisions': {
      const [decisions] = await Promise.all([sources.decisions])
      return <RunDecisionsPanel detail={{ decisions }} />
    }
    case 'verification': {
      const [checks, criteria] = await Promise.all([
        sources.checks,
        sources.criteria,
      ])
      return <RunVerificationPanel detail={{ checks, criteria }} />
    }
    case 'development': {
      const [development, executions] = await Promise.all([
        sources.development,
        sources.executions,
      ])
      return <RunDevelopmentPanel detail={{ run, development, executions }} />
    }
    case 'activity': {
      const [activity, executions] = await Promise.all([
        sources.activity,
        sources.executions,
      ])
      return (
        <RunActivityPanel
          detail={{ run, activity, executions }}
          query={query}
        />
      )
    }
    default:
      return null
  }
}

export async function RunDetailData({
  orgId,
  params,
  searchParams,
}: {
  orgId: string
  params: Promise<{ runId: string }>
  searchParams: Promise<DeliveryRunQuery>
}) {
  const [{ runId }, query] = await Promise.all([params, searchParams])
  const sources = startDeliveryRun(orgId, runId, query)
  const result = await sources.run
  if (result.error)
    return (
      <AppError
        title="Delivery run could not be loaded"
        error={result.error}
        variant="banner"
      />
    )
  const now = nowUnixSeconds()
  return (
    <RunTabs runId={result.data.id} query={query}>
      {DELIVERY_RUN_SECTIONS.map((label) => {
        const section = label.toLowerCase()
        return (
          <TabsContent key={section} value={section} id={section}>
            <Suspense
              fallback={
                <div
                  className="bg-muted h-52 animate-pulse rounded"
                  aria-label={`Loading ${label}`}
                />
              }
            >
              <RunPanelData
                section={section}
                sources={sources}
                run={result.data}
                query={query}
                now={now}
              />
            </Suspense>
          </TabsContent>
        )
      })}
    </RunTabs>
  )
}
