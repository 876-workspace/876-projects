import type { Metadata } from 'next'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { DailyReviewView } from '@/features/daily-review/components/daily-review-view'
import { Callout } from '@/design-system/data/callout'

export const metadata: Metadata = { title: 'Review' }

export default async function DailyReviewPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; project?: string }>
}) {
  const access = await requireAppAccess({
    module: 'documentation',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { date, project } = await searchParams
  const validDate =
    typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)
      ? date
      : undefined
  const result = await projects.knowledge.dailyReview.get(orgId, {
    ...(validDate ? { date: validDate } : {}),
    ...(project ? { project } : {}),
  })
  const canMaintain = canAccess(access, 'docs.maintain')

  return (
    <div className="projects-page min-w-0">
      <ProjectsPageHeader title="Review" />
      <div className="mt-4">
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
            basePath="/review"
            projectFilter={project ?? null}
          />
        )}
      </div>
    </div>
  )
}
