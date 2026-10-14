'use client'

import type { ReactNode } from 'react'
import { useSearchParams } from 'next/navigation'

import { resolveProjectStatusFilter } from '@/features/projects/project-status'
import { ProjectsToolbar } from './projects-toolbar'

export function ProjectsSection({
  orgSlug,
  children,
}: {
  orgSlug: string
  children: ReactNode
}) {
  const searchStatus = useSearchParams().get('status')
  const status = resolveProjectStatusFilter(searchStatus)

  return (
    <div className="space-y-5">
      <ProjectsToolbar orgSlug={orgSlug} status={status} />
      {children}
    </div>
  )
}
