'use client'

import { ArtifactEnhancer } from '@876/projects-ui/artifact/enhancer'
import { RichDocReader } from '@876/projects-ui/richdoc/reader'
import { ReferenceEnhancer } from '@876/projects-ui/richdoc/references'
import type { RichDoc } from '@876/projects/richdoc'
import { useCallback, useMemo } from 'react'

import { createReferenceResolver } from '@/lib/client/references'
import {
  artifactContentUrl,
  planArtifactsClient,
} from '@/lib/client/plan-artifacts'

/**
 * App-owned rich reader: server-safe static rendering with client-side
 * reference enhancement over the typed retrieve BFFs, plus live artifact
 * embeds when the project scope is known. Unavailable targets keep their
 * stored fallback without leaking private data.
 */
export function RichDocView({
  value,
  headingOffset,
  projectId,
}: {
  value: RichDoc
  headingOffset?: 0 | 1 | 2
  projectId?: string
}) {
  const resolve = useMemo(() => createReferenceResolver(), [])
  // Stable identities: the enhancer remounts live frames whenever these
  // change, so inline closures would thrash embeds on every render.
  const resolveArtifact = useCallback(
    async (artifactId: string, version: number) => {
      const result = await planArtifactsClient.resolve(
        projectId ?? '',
        artifactId,
        version
      )
      if (result.error || !result.data) return null
      return {
        available: result.data.available,
        title: result.data.title,
        description: result.data.description,
        fallbackText: result.data.fallbackText,
      }
    },
    [projectId]
  )
  const embedUrl = useCallback(
    (artifactId: string, version: number) =>
      artifactContentUrl(projectId ?? '', artifactId, version),
    [projectId]
  )
  const reader = (
    <ReferenceEnhancer value={value} resolve={resolve}>
      <RichDocReader value={value} headingOffset={headingOffset} />
    </ReferenceEnhancer>
  )
  if (!projectId) return reader
  return (
    <ArtifactEnhancer
      value={value}
      resolve={resolveArtifact}
      embedUrl={embedUrl}
    >
      {reader}
    </ArtifactEnhancer>
  )
}
