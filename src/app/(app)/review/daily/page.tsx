import type { Metadata } from 'next'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import {
  Page,
  PageBack,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { DailyReviewView } from '@/features/daily-review/components/daily-review-view'
import { Callout } from '@/design-system/data/callout'

export const metadata: Metadata = { title: 'Daily digest' }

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
    <Page>
      <PageBack href="/review" label="Review" />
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
            basePath="/review/daily"
            projectFilter={project ?? null}
          />
        )}
      </div>
    </Page>
  )
}
