import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'

import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { BriefDetailView } from '@/features/delivery/components/brief-detail-view'
import { loadBriefDetail } from '@/features/delivery/lib/load-brief-detail'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'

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

  const { brief, run, revisions, notes, executions, reports, checks } =
    loaded.data
  const backHref = run
    ? `/runs/${encodeURIComponent(run.id)}`
    : '/issues'
  const backLabel = run ? `Run #${run.number}: ${run.title}` : 'Issues'

  return (
    <>
      <ProjectsPageHeader
        eyebrow={
          <Link href={backHref} className="hover:text-fg">
            {backLabel}
          </Link>
        }
        title={brief.title}
      />
      <BriefDetailView
        brief={brief}
        run={run}
        revisions={revisions}
        notes={notes}
        executions={executions}
        reports={reports}
        checks={checks}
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
    <div className="projects-page">
      <Suspense
        fallback={
          <div
            className="grid gap-4"
            aria-label="Loading brief"
            aria-hidden="true"
          >
            <ProjectsSkeleton className="h-10" />
            <ProjectsSkeleton className="h-52" />
          </div>
        }
      >
        <BriefDetailData orgId={orgId} params={params} />
      </Suspense>
    </div>
  )
}
