'use client'

import { useParams } from 'next/navigation'

import { ProjectsResourceNotFound } from '@/lib/not-found/projects-resource-not-found'

export default function PostNotFound() {
  const { projectId } = useParams<{ projectId: string }>()
  return (
    <ProjectsResourceNotFound
      resource="post"
      backHref={`/projects/${encodeURIComponent(decodeURIComponent(projectId))}/posts`}
    />
  )
}
