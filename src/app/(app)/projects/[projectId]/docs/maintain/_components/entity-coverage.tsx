'use client'

import { useRef, useState, useTransition } from 'react'
import Link from 'next/link'
import { ChevronRightIcon } from '@heroicons/react/20/solid'
import type {
  DocsCoverageEntry,
  DocsGapsResponse,
  SoftwareEntity,
} from '@876/projects/contracts'
import {
  docsEntityDepthVocabulary,
  DOCS_KIND_LABELS,
} from '@876/projects/docs-vocabulary'
import { Badge } from '@/design-system/primitives/badge'
import {
  createDocumentationIssue,
  loadCoverageGaps,
} from '../_lib/coverage-actions'
import { Callout } from '@/design-system/data/callout'
import { Skeleton } from '@/design-system/data/skeleton'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button } from '@/design-system/primitives/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/data/table'

type Props = {
  projectId: string
  entities: SoftwareEntity[]
  entries: DocsCoverageEntry[]
  unbound: DocsGapsResponse['unbound']
}

export function EntityCoverage({
  projectId,
  entities,
  entries,
  unbound,
}: Props) {
  const [selected, setSelected] = useState<string | null>(null)
  const [gaps, setGaps] = useState<DocsGapsResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const requestId = useRef(0)
  const byId = new Map(entities.map((entity) => [entity.id, entity]))
  const byEntry = new Map(entries.map((entry) => [entry.entityId, entry]))
  const unboundIds = new Set(unbound.map((entity) => entity.entityId))

  function select(entityId: string, cursor?: string) {
    const currentRequest = ++requestId.current
    setSelected(entityId)
    setError(null)
    if (!cursor) setGaps(null)
    startTransition(async () => {
      try {
        const result = await loadCoverageGaps(projectId, entityId, cursor)
        if (currentRequest !== requestId.current) return
        if (result.error) setError(result.error.message)
        else setGaps(result.data)
      } catch (cause) {
        if (currentRequest === requestId.current && cause instanceof Error)
          setError(cause.message)
      }
    })
  }

  function productFor(entity: SoftwareEntity) {
    let parentId = entity.parentEntityId
    const visited = new Set<string>([entity.id])
    while (parentId && !visited.has(parentId)) {
      visited.add(parentId)
      const parent = byId.get(parentId)
      if (!parent) break
      if (parent.kind === 'application') return parent.id
      parentId = parent.parentEntityId
    }
    return null
  }

  function row(entity: SoftwareEntity) {
    const entry = byEntry.get(entity.id)
    const totals = selected === entity.id && gaps ? gaps.totals : entry?.totals
    return (
      <li key={entity.id} className="py-2">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            className="focus-visible:outline-info text-fg rounded-sm font-medium hover:underline focus-visible:outline-2"
            aria-expanded={selected === entity.id}
            aria-controls="entity-coverage-gaps"
            onClick={() => select(entity.id)}
          >
            {entity.name}
          </button>
          <span title={docsEntityDepthVocabulary[entity.docDepth].definition}>
            <Badge variant="dot" tone="neutral">
              {entity.docDepth}
            </Badge>
          </span>
          {totals ? (
            <>
              <span className="text-fg-muted text-small tabular-nums">
                {totals.ok} of{' '}
                {Object.values(totals).reduce((sum, count) => sum + count, 0)}{' '}
                pages verified
              </span>
              {(['missing', 'stale', 'stub', 'incomplete'] as const).map(
                (state) =>
                  totals[state] ? (
                    <span key={state} className="text-small tabular-nums">
                      {state}: {totals[state]}
                    </span>
                  ) : null
              )}
              {totals.missing + totals.stale + totals.stub + totals.incomplete >
              0 ? (
                <DocumentArea projectId={projectId} entityId={entity.id} />
              ) : null}
            </>
          ) : null}
        </div>
      </li>
    )
  }

  if (!entities.length)
    return <p className="text-fg-muted text-small">Not documented yet</p>
  const areas = entities.filter(
    (entity) => entity.kind === 'area' && !unboundIds.has(entity.id)
  )
  const products = entities.filter((entity) => entity.kind === 'application')
  return (
    <div className="flex flex-col gap-3">
      {products.map((product) => (
        <div key={product.id}>
          <ul aria-label={product.name}>
            {!unboundIds.has(product.id) ? (
              row(product)
            ) : (
              <li className="text-small font-medium">{product.name}</li>
            )}
            <li className="ml-5">
              <ul>
                {areas
                  .filter((area) => productFor(area) === product.id)
                  .map(row)}
              </ul>
            </li>
          </ul>
        </div>
      ))}
      <ul>{areas.filter((area) => productFor(area) === null).map(row)}</ul>
      <div id="entity-coverage-gaps" aria-busy={pending} aria-live="polite">
        {error ? (
          <Callout tone="negative" role="alert">
            {error}
          </Callout>
        ) : null}
        {pending ? <Skeleton className="h-20" /> : null}
        {gaps ? (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Kind</TableHead>
                  <TableHead>Page</TableHead>
                  <TableHead>State</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {gaps.gaps.map((gap) => (
                  <TableRow key={`${gap.entityId}:${gap.suggestedUnitKey}`}>
                    <TableCell className="text-fg-muted whitespace-normal">
                      {DOCS_KIND_LABELS[gap.kind]}
                    </TableCell>
                    <TableCell className="font-medium whitespace-normal">
                      {gap.unitKey ?? gap.suggestedUnitKey}
                    </TableCell>
                    <TableCell className="whitespace-normal">
                      <Badge variant="dot" tone="neutral">
                        {gap.state}
                      </Badge>
                      {gap.state === 'incomplete' ? (
                        <ul>
                          {gap.missingFields.map((field) => (
                            <li key={field}>{field}</li>
                          ))}
                        </ul>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {gaps.hasMore && gaps.nextCursor && selected ? (
              <Button
                variant="secondary"
                disabled={pending}
                onClick={() => select(selected, gaps.nextCursor!)}
              >
                Page
                <ChevronRightIcon aria-hidden="true" />
              </Button>
            ) : null}
          </>
        ) : null}
      </div>
      {unbound.length ? (
        <div>
          <p className="text-fg-muted text-small">
            No source is linked to these yet, so what they are missing cannot be
            worked out.
          </p>
          <ul>
            {unbound.map((entity) => (
              <li key={entity.entityId}>
                {byId.get(entity.entityId)?.name ?? entity.entityKey}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  )
}

function DocumentArea({
  projectId,
  entityId,
}: {
  projectId: string
  entityId: string
}) {
  const [issue, setIssue] = useState<{ id: string; identifier: string } | null>(
    null
  )
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  return (
    <>
      {issue ? (
        <Link
          href={`/issues/${encodeURIComponent(issue.id)}`}
          className="text-info underline"
        >
          {issue.identifier}
        </Link>
      ) : (
        <ActionButton
          variant="secondary"
          busy={pending}
          onClick={() =>
            startTransition(async () => {
              setError(null)
              try {
                const result = await createDocumentationIssue({
                  projectId,
                  entityId,
                })
                if (result.data) setIssue(result.data)
                if (result.error) setError(result.error.message)
              } catch (cause) {
                if (cause instanceof Error) setError(cause.message)
              }
            })
          }
        >
          Document this area
        </ActionButton>
      )}
      {error ? (
        <Callout tone="negative" role="alert">
          {error}
        </Callout>
      ) : null}
    </>
  )
}
