import { Suspense, type ReactNode } from 'react'

import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

import { MemberCard } from './_components/member-card.js'
import { MemberHeaderData } from './_components/member-header-data.js'

export default async function MemberLayout({
  children,
  params,
}: {
  children: ReactNode
  params: Promise<{ membershipId: string }>
}) {
  const { membershipId } = await params

  return (
    <MemberCard
      membershipId={membershipId}
      header={
        <Suspense key={membershipId} fallback={<MemberHeaderFallback />}>
          <MemberHeaderData membershipId={membershipId} />
        </Suspense>
      }
    >
      {children}
    </MemberCard>
  )
}

function MemberHeaderFallback() {
  return (
    <header className="flex items-start gap-3">
      <ProjectsSkeleton className="size-11 shrink-0 rounded-full" />
      <div className="flex flex-1 flex-col gap-2">
        <ProjectsSkeleton className="h-5 w-48" />
        <ProjectsSkeleton className="h-3 w-36" />
      </div>
    </header>
  )
}
