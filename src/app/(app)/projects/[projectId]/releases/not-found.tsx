'use client'

import { useParams } from 'next/navigation'

import { ProjectsResourceNotFound } from '@/lib/not-found/projects-resource-not-found'

export default function ReleaseNotFound() {
  const { projectId } = useParams<{ projectId: string }>()
  return (
    <ProjectsResourceNotFound
      resource="release"
      backHref={`/projects/${encodeURIComponent(decodeURIComponent(projectId))}/releases`}
    />
  )
}
