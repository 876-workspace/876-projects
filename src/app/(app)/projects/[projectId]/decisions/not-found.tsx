'use client'

import { useParams } from 'next/navigation'

import { ProjectsResourceNotFound } from '@/lib/not-found/projects-resource-not-found'

export default function DecisionNotFound() {
  const { projectId } = useParams<{ projectId: string }>()
  return (
    <ProjectsResourceNotFound
      resource="decision"
      backHref={`/projects/${encodeURIComponent(decodeURIComponent(projectId))}/decisions`}
    />
  )
}
