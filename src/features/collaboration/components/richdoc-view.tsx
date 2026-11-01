'use client'

import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { BlockEnhancer } from '@/features/exhibits/block-enhancer'
import { ArtifactEnhancer } from '@/features/artifact/artifact-enhancer'
import { RichDocReader } from '@/features/richdoc/reader'
import { ReferenceEnhancer } from '@/features/richdoc/references'
import type { RichDoc } from '@876/projects/richdoc'
import { useCallback, useMemo, useRef, useState } from 'react'
import { richDocToPlainText } from '@876/projects/richdoc'

import { createReferenceResolver } from '@/lib/client/references'
import {
  artifactContentUrl,
  planArtifactsClient,
} from '@/lib/client/plan-artifacts'

/**
 * App-owned rich reader: server-safe static rendering with client-side
 * reference enhancement over the typed retrieve BFFs, plus live artifact
 * embeds when the project scope is known, and lazy-loaded richer views for
 * upgradeable blocks (static HTML stays if a view fails). Unavailable targets keep their
 * stored fallback without leaking private data.
 */
export function RichDocView({
  value,
  headingOffset,
  headingAnchors,
  projectId,
  planContext,
  currentUserId,
}: {
  value: RichDoc
  headingOffset?: 0 | 1 | 2
  headingAnchors?: boolean
  projectId?: string
  planContext?: {
    planId: string
    title: string
    revision: number
    revisionId?: string
  }
  currentUserId?: string
}) {
  const container = useRef<HTMLDivElement>(null)
  const [copyStatus, setCopyStatus] = useState('')
  const decisions = value.blocks.filter(
    (block) => block.type === 'decision' && block.data.options?.length
  )
  const copyPrompt = async () => {
    const lines = decisions.map((block) => {
      if (block.type !== 'decision') return ''
      const mount = [
        ...(container.current?.querySelectorAll<HTMLElement>(
          '[data-upgrade-for]'
        ) ?? []),
      ].find((element) => element.dataset.upgradeFor === `rd-${block.id}`)
      const selected = mount?.querySelector<HTMLInputElement>('input:checked')
      const title = richDocToPlainText({
        schema: '876.richdoc',
        version: 1,
        blocks: [
          {
            id: 'title',
            type: 'paragraph',
            data: { content: block.data.title },
          },
        ],
      })
      return `${title}: ${selected?.dataset.decisionOptionLabel ?? 'No option selected'}`
    })
    try {
      await navigator.clipboard.writeText(
        [
          `Plan: ${planContext?.title} (${planContext?.planId})`,
          `Revision: ${planContext?.revision}`,
          ...lines,
        ].join('\n')
      )
      setCopyStatus('Copied')
    } catch {
      setCopyStatus('Clipboard unavailable')
    }
  }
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
  const exhibitContextValue = useMemo(
    () =>
      planContext?.revisionId
        ? {
            projectId,
            planId: planContext.planId,
            revisionId: planContext.revisionId,
            currentUserId,
          }
        : null,
    [projectId, planContext, currentUserId]
  )
  const reader = (
    <ReferenceEnhancer value={value} resolve={resolve}>
      <BlockEnhancer value={value} planContext={exhibitContextValue}>
        <RichDocReader
          value={value}
          headingOffset={headingOffset}
          headingAnchors={headingAnchors}
        />
      </BlockEnhancer>
    </ReferenceEnhancer>
  )
  const content = (
    <div ref={container}>
      {reader}
      {planContext && !planContext.revisionId && decisions.length > 0 && (
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <ProjectsButton
            type="button"
            variant="outline"
            size="sm"
            onClick={copyPrompt}
          >
            Copy as prompt
          </ProjectsButton>
          <span role="status" className="text-fg-muted text-small">
            {copyStatus}
          </span>
        </div>
      )}
    </div>
  )
  if (!projectId) return content
  return (
    <ArtifactEnhancer
      value={value}
      resolve={resolveArtifact}
      embedUrl={embedUrl}
    >
      {content}
    </ArtifactEnhancer>
  )
}
