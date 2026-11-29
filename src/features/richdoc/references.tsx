'use client'

import type { RichDoc } from '@876/projects/richdoc'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useReaderEnhancements } from './use-reader-enhancements.js'

export interface ResolvedReference {
  title: string
  url?: string
  status?: string
  identifier?: string
  assignee?: string | null
}

/**
 * App-provided resolver over typed BFFs. Returns the live target or null
 * when missing, deleted, or inaccessible. Rejections are treated as
 * unavailable; error bodies never render.
 */
export type ReferenceResolver = (
  targetType: string,
  targetId: string
) => Promise<ResolvedReference | null>

/** Types with a live read API. Software entities have no catalog resolver
 * yet (PROJ-492), so they always render the stored fallback. */
const RESOLVABLE_TYPES = ['goal', 'issue', 'run']

const TYPE_LABELS: Record<string, string> = {
  goal: 'Goal',
  issue: 'Issue',
  run: 'Run',
  'software-entity': 'Software entity',
}

export function ReferenceChip({
  targetType,
  targetId,
  fallbackTitle,
  fallbackSummary,
  resolve,
}: {
  targetType: string
  targetId: string
  fallbackTitle: string
  fallbackSummary?: string
  resolve?: ReferenceResolver
}) {
  const [resolved, setResolved] = useState<
    ResolvedReference | null | undefined
  >(undefined)
  const typeLabel = TYPE_LABELS[targetType] ?? 'Reference'

  useEffect(() => {
    if (!resolve || !RESOLVABLE_TYPES.includes(targetType)) return
    let cancelled = false
    void resolve(targetType, targetId)
      .then((result) => {
        if (!cancelled) setResolved(result)
      })
      .catch(() => {
        if (!cancelled) setResolved(null)
      })
    return () => {
      cancelled = true
    }
  }, [resolve, targetType, targetId])

  if (resolved === undefined) {
    return (
      <span className="rd-chip">
        <span className="rd-chip-kind">{typeLabel}</span>{' '}
        <span className="rd-chip-title">{fallbackTitle}</span>
      </span>
    )
  }
  if (resolved === null) {
    return (
      <span className="rd-chip rd-chip-unavailable">
        <span className="rd-chip-kind">{typeLabel}</span>{' '}
        <span className="rd-chip-title">{fallbackTitle}</span>{' '}
        <span className="rd-chip-state">Unavailable</span>
        {fallbackSummary ? (
          <span className="rd-chip-summary">{fallbackSummary}</span>
        ) : null}
      </span>
    )
  }
  const title = (
    <span className="rd-chip-title">
      {resolved.url ? (
        <a href={resolved.url}>{resolved.title}</a>
      ) : (
        resolved.title
      )}
    </span>
  )
  return (
    <span className="rd-chip rd-chip-live">
      <span className="rd-chip-kind">{typeLabel}</span> {title}
      {resolved.status ? (
        <span className="rd-chip-state">{resolved.status}</span>
      ) : null}
    </span>
  )
}

/**
 * Hydrates reference spans in static reader HTML into live chips. The
 * static fallback stays until resolution settles, so readers never flash
 * empty states.
 */
export function ReferenceEnhancer({
  value,
  resolve,
  children,
}: {
  value: RichDoc
  resolve?: ReferenceResolver
  children: React.ReactNode
}) {
  const rootRef = useRef<HTMLDivElement>(null)
  const blocks = useMemo(
    () => new Map(value.blocks.map((block) => [block.id, block])),
    [value]
  )
  const render = useCallback(
    (span: HTMLElement) => {
      const targetType = span.getAttribute('data-target-type') ?? ''
      const targetId = span.getAttribute('data-target-id') ?? ''
      const host = span.closest('[id^="rd-"]')
      const blockId = host?.id.replace(/^rd-/, '') ?? ''
      const block = blocks.get(blockId)
      const data = (block?.data ?? {}) as Record<string, unknown>
      const fallback =
        block?.type === 'dependency'
          ? {
              title: String(data.fallbackTitle ?? span.textContent ?? ''),
            }
          : {
              title: String(
                (data.fallback as { title?: unknown } | undefined)?.title ??
                  span.textContent ??
                  ''
              ),
              summary: (data.fallback as { summary?: unknown } | undefined)
                ?.summary as string | undefined,
            }
      return (
        <ReferenceChip
          key={`${targetType}/${targetId}`}
          targetType={targetType}
          targetId={targetId}
          fallbackTitle={fallback.title}
          fallbackSummary={fallback.summary}
          resolve={resolve}
        />
      )
    },
    [blocks, resolve]
  )
  useReaderEnhancements(
    rootRef,
    resolve ? 'span[data-target-type][data-target-id]' : ':not(*)',
    render
  )

  return <div ref={rootRef}>{children}</div>
}
