import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { projectMetadata } from '@/lib/metadata/record-titles'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { Page, PageHeader, PageTitle } from '@/design-system/layout/page'
import { ProjectBreadcrumb } from '../../_components/project-breadcrumb.js'
import { ProjectTabs } from '../../_components/project-tabs.js'
import { DailyReviewView } from '@/features/daily-review/components/daily-review-view'
import { Callout } from '@/design-system/data/callout'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string }>
}): Promise<Metadata> {
  return projectMetadata(params, 'Daily digest')
}

export default async function ProjectDailyReviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>
  searchParams: Promise<{ date?: string }>
}) {
  const access = await requireAppAccess({
    module: 'documentation',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId } = await params
  const { date } = await searchParams
  const validDate =
    typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)
      ? date
      : undefined
  const result = await projects.knowledge.dailyReview.forProject(
    orgId,
    projectId,
    validDate ? { date: validDate } : {}
  )
  if (
    result.error?.code === 'projects/project-not-found' ||
    result.error?.code === 'projects/docs-page-not-found'
  ) {
    notFound()
  }
  const canMaintain = canAccess(access, 'docs.maintain')

  return (
    <Page>
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />
      <PageHeader>
        <PageTitle>Daily digest</PageTitle>
      </PageHeader>
      <div>
        {result.error || !result.data ? (
          <Callout
            tone="negative"
            role="alert"
            label="Daily review could not be loaded"
          >
            {result.error?.message ?? 'Please try again.'}
          </Callout>
        ) : (
          <DailyReviewView
            review={result.data}
            canMaintain={canMaintain}
            basePath={`/projects/${encodeURIComponent(projectId)}/review/daily`}
            projectFilter={null}
          />
        )}
      </div>
    </Page>
  )
}
