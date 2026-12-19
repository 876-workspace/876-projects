import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'

import { Page } from '@/design-system/layout/page'
import { RecordDetail } from '@/design-system/adaptive/record-detail/record-detail'
import { BriefDetailView } from '@/features/delivery/components/brief-detail-view'
import { loadBriefDetail } from '@/features/delivery/lib/load-brief-detail'
import { runLabel } from '@/features/delivery/lib/run-label'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { Callout } from '@/design-system/data/callout'
import { Skeleton } from '@/design-system/data/skeleton'

export const metadata: Metadata = { title: 'Brief' }

async function BriefDetailData({
  orgId,
  params,
}: {
  orgId: string
  params: Promise<{ briefId: string }>
}) {
  const { briefId } = await params
  const loaded = await loadBriefDetail(orgId, briefId)
  if (loaded.error) {
    if (loaded.error.code === 'projects/brief-not-found') {
      notFound()
    }
    return (
      <p role="alert" className="text-bad text-small">
        {loaded.error.message}
      </p>
    )
  }

  const {
    brief,
    run,
    revisions,
    notes,
    executions,
    reports,
    checks,
    problems,
    sectionErrors,
  } = loaded.data
  const backHref = run ? `/runs/${encodeURIComponent(run.id)}` : '/issues'
  const backLabel = run
    ? runLabel({ number: run.number, title: run.title })
    : 'Issues'

  return (
    <>
      <RecordDetail.Header
        title={brief.title}
        back={{ href: backHref, label: backLabel }}
        meta={[
          <Link key="parent" href={backHref} className="hover:text-fg">
            {backLabel}
          </Link>,
        ]}
      />
      {problems.length > 0 ? (
        <div className="mb-4">
          <Callout
            tone="warning"
            role="status"
            label="Some of this page could not be loaded"
          >
            {problems.join(' ')}
          </Callout>
        </div>
      ) : null}
      <BriefDetailView
        brief={brief}
        run={run}
        revisions={revisions}
        notes={notes}
        executions={executions}
        reports={reports}
        checks={checks}
        sectionErrors={sectionErrors}
      />
    </>
  )
}

export default async function DeliveryBriefPage({
  params,
}: {
  params: Promise<{ briefId: string }>
}) {
  await requireAppAccess({
    module: 'delivery',
    permission: 'delivery.view',
  })
  const { orgId } = await requireProjectsContext()

  return (
    <Page>
      <Suspense
        fallback={
          <div
            className="grid gap-4"
            aria-label="Loading brief"
            aria-hidden="true"
          >
            <Skeleton className="h-10" />
            <Skeleton className="h-52" />
          </div>
        }
      >
        <BriefDetailData orgId={orgId} params={params} />
      </Suspense>
    </Page>
  )
}
