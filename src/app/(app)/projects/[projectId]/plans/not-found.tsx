'use client'

import { useParams } from 'next/navigation'

import { ProjectsResourceNotFound } from '@/lib/not-found/projects-resource-not-found'

export default function PlanNotFound() {
  const { projectId } = useParams<{ projectId: string }>()
  return (
    <ProjectsResourceNotFound
      resource="plan"
      backHref={`/projects/${encodeURIComponent(decodeURIComponent(projectId))}/plans`}
    />
  )
}
