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
      const [wikiPages, executions] = await Promise.all([
        sources.wikiPages,
        sources.executions,
      ])
      return <RunPlanPanel detail={{ run, wikiPages, executions }} />
    }
    case 'steps': {
      const [steps] = await Promise.all([sources.steps])
      return <RunStepsPanel detail={{ steps }} />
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
      const [briefs, executions, reports, checks] = await Promise.all([
        sources.briefs,
        sources.executions,
        sources.reports,
        sources.checks,
      ])
      return <RunBriefsPanel detail={{ briefs, executions, reports, checks }} />
    }
    case 'reports': {
      const [reports, briefs, executions, checks] = await Promise.all([
        sources.reports,
        sources.briefs,
        sources.executions,
        sources.checks,
      ])
      return (
        <RunReportsPanel
          detail={{ run, reports, briefs, executions, checks }}
          query={query}
        />
      )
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
      const [development, executions, repositories, repositoryLinks] =
        await Promise.all([
          sources.development,
          sources.executions,
          sources.repositories,
          sources.repositoryLinks,
        ])
      return (
        <RunDevelopmentPanel
          detail={{
            run,
            development,
            executions,
            repositories,
            repositoryLinks,
          }}
        />
      )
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
    <RunTabs query={query}>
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
