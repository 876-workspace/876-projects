'use client'

import Link from 'next/link'
import { useEffect, useId, useRef, useState } from 'react'
import type { DocsNavPage } from '@876/projects/contracts'

import { Badge } from '@/design-system/primitives/badge'
import { buttonVariants } from '@/design-system/primitives/button'
import { cn } from '@/lib/utils'

import {
  executeBulkDocsAction,
  fetchMaintainerDocsPages,
} from '../docs-bulk-client.js'
import {
  isDocsPageArchived,
  type DocsBulkAction,
  type DocsBulkBatchOutcome,
} from '../docs-bulk-contracts.js'
import { docsPageHref } from '../docs-tree.js'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { Button } from '@/design-system/primitives/button'
import { Callout } from '@/design-system/data/callout'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/design-system/overlays/dialog'
import { Spinner } from '@/components/ui/components/spinner'

export type DocsBulkActionsProps = {
  projectId: string
  /** The project's docs base URL (`/projects/{id}/docs`). */
  base: string
  initialPages: readonly DocsNavPage[]
  /** Same `docs.maintain` permission the API checks. Readers see nothing. */
  canMaintain: boolean
  initialShowArchived?: boolean
}

type PageLabelMeta = {
  title: string
  key: string
}

type ResultSnapshot = {
  outcome: DocsBulkBatchOutcome
  pageMeta: Record<string, PageLabelMeta>
}

const checkboxClass =
  'size-4 shrink-0 cursor-pointer rounded-sm accent-primary focus-visible:outline-info focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50'

const linkClass =
  'text-fg font-medium hover:underline focus-visible:outline-info rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2'

function pluralPages(count: number): string {
  return count === 1 ? '1 page' : `${count} pages`
}

function formatArchivedDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleDateString('en-GB', { timeZone: 'UTC' })
}

function actionPastTense(action: DocsBulkAction): string {
  if (action === 'archive') return 'Archived'
  if (action === 'restore') return 'Restored'
  return 'Deleted'
}

function buildResultSummary(outcome: DocsBulkBatchOutcome): string {
  const parts: string[] = []
  if (outcome.action === 'archive') {
    parts.push(`Archived ${pluralPages(outcome.updated.length)}`)
  } else if (outcome.action === 'restore') {
    parts.push(`Restored ${pluralPages(outcome.updated.length)}`)
  } else {
    parts.push(`Deleted ${pluralPages(outcome.updated.length)} permanently`)
  }
  if (outcome.missing.length > 0)
    parts.push(`${outcome.missing.length} missing`)
  if (outcome.unchanged.length > 0) {
    parts.push(
      outcome.action === 'archive'
        ? `${outcome.unchanged.length} already archived`
        : `${outcome.unchanged.length} already active`
    )
  }
  if (outcome.failed.length > 0) parts.push(`${outcome.failed.length} failed`)
  return `${parts.join(' · ')}.`
}

/**
 * Maintainer page list with multi-select, a "Show archived" filter
 * (`includeArchived=true`), and bulk Archive, Restore, and Delete permanently
 * actions. Renders nothing when `canMaintain` is false so readers never see
 * maintainer controls or archived rows.
 */
export function DocsBulkActions(props: DocsBulkActionsProps) {
  if (!props.canMaintain) return null
  return <DocsBulkActionsPanel {...props} />
}

function DocsBulkActionsPanel({
  projectId,
  base,
  initialPages,
  initialShowArchived = false,
}: DocsBulkActionsProps) {
  const idPrefix = useId()
  const headingId = `${idPrefix}-heading`
  const selectAllId = `${idPrefix}-select-all`
  const showArchivedId = `${idPrefix}-show-archived`

  const [pages, setPages] = useState<DocsNavPage[]>(() =>
    initialShowArchived
      ? [...initialPages]
      : initialPages.filter((page) => !isDocsPageArchived(page))
  )
  const [showArchived, setShowArchived] = useState(initialShowArchived)
  const [loadingPages, setLoadingPages] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const [busyAction, setBusyAction] = useState<DocsBulkAction | null>(null)
  const [batchProgress, setBatchProgress] = useState<{
    completedBatches: number
    totalBatches: number
  } | null>(null)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
  const [lastResult, setLastResult] = useState<ResultSnapshot | null>(null)

  const fetchRequestIdRef = useRef(0)
  const fetchAbortRef = useRef<AbortController | null>(null)
  const selectAllRef = useRef<HTMLInputElement | null>(null)
  const deleteTriggerRef = useRef<HTMLButtonElement | null>(null)
  const cancelDeleteRef = useRef<HTMLButtonElement | null>(null)
  const resultRegionRef = useRef<HTMLDivElement | null>(null)
  const showArchivedRef = useRef<HTMLInputElement | null>(null)
  const pendingResultFocusRef = useRef(false)

  const busy = busyAction !== null
  const visibleIds = pages.map((page) => page.id)
  const selectedOrderedIds = visibleIds.filter((id) => selectedIds.has(id))
  const selectedPages = pages.filter((page) => selectedIds.has(page.id))
  const selectedCount = selectedOrderedIds.length
  const selectedActiveCount = selectedPages.filter(
    (page) => !isDocsPageArchived(page)
  ).length
  const selectedArchivedCount = selectedPages.filter((page) =>
    isDocsPageArchived(page)
  ).length
  const allSelected = pages.length > 0 && selectedCount === pages.length
  const someSelected = selectedCount > 0 && !allSelected
  const archivedCount = pages.filter((page) => isDocsPageArchived(page)).length

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someSelected
    }
  }, [someSelected])

  useEffect(() => {
    return () => {
      fetchAbortRef.current?.abort()
    }
  }, [])

  useEffect(() => {
    if (!pendingResultFocusRef.current || !lastResult) return
    pendingResultFocusRef.current = false
    resultRegionRef.current?.focus()
  }, [lastResult])

  function toggleSelectAll() {
    if (busy || loadingPages) return
    if (allSelected) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(visibleIds))
    }
  }

  function toggleRow(pageId: string) {
    if (busy || loadingPages) return
    setSelectedIds((current) => {
      const next = new Set(current)
      if (next.has(pageId)) next.delete(pageId)
      else next.add(pageId)
      return next
    })
  }

  async function handleToggleShowArchived(next: boolean) {
    if (busy || loadingPages) return
    fetchAbortRef.current?.abort()
    const controller = new AbortController()
    fetchAbortRef.current = controller
    const requestId = ++fetchRequestIdRef.current

    setShowArchived(next)
    setLoadingPages(true)
    setLoadError(null)

    const result = await fetchMaintainerDocsPages(projectId, {
      includeArchived: next,
      signal: controller.signal,
    })

    if (requestId !== fetchRequestIdRef.current) return
    setLoadingPages(false)

    if (result.error) {
      if (result.error.code === 'network/aborted') return
      setShowArchived(!next)
      setLoadError(result.error.message)
      if (
        typeof document !== 'undefined' &&
        document.activeElement === document.body
      ) {
        showArchivedRef.current?.focus()
      }
      return
    }

    const nextPages = next
      ? result.data
      : result.data.filter((page) => !isDocsPageArchived(page))
    const nextIds = new Set(nextPages.map((page) => page.id))
    setPages(nextPages)
    setSelectedIds((current) => {
      const pruned = new Set<string>()
      for (const id of current) {
        if (nextIds.has(id)) pruned.add(id)
      }
      return pruned
    })
    if (
      typeof document !== 'undefined' &&
      document.activeElement === document.body
    ) {
      showArchivedRef.current?.focus()
    }
  }

  function resolveDialogFinalFocus(): HTMLElement | null {
    const trigger = deleteTriggerRef.current
    if (trigger && !trigger.disabled) return trigger
    return resultRegionRef.current ?? showArchivedRef.current
  }

  async function runBulkAction(action: DocsBulkAction, confirm?: boolean) {
    if (busy || loadingPages) return

    const targetPageIds =
      action === 'archive'
        ? selectedPages
            .filter((page) => !isDocsPageArchived(page))
            .map((page) => page.id)
        : action === 'restore'
          ? selectedPages
              .filter((page) => isDocsPageArchived(page))
              .map((page) => page.id)
          : selectedOrderedIds

    if (targetPageIds.length === 0) return

    const pageMeta: Record<string, PageLabelMeta> = {}
    for (const page of pages) {
      pageMeta[page.id] = { title: page.title, key: page.key }
    }

    setBusyAction(action)
    setBatchProgress(null)
    setLoadError(null)

    const outcome = await executeBulkDocsAction({
      projectId,
      action,
      pageIds: targetPageIds,
      confirm,
      onProgress: setBatchProgress,
    })

    const updatedSet = new Set(outcome.updated)
    const missingSet = new Set(outcome.missing)
    const failedSet = new Set(outcome.failed)
    const archivedTimestamp = new Date().toISOString()

    setPages((current) => {
      if (action === 'archive') {
        if (showArchived) {
          return current
            .filter((page) => !missingSet.has(page.id))
            .map((page) =>
              updatedSet.has(page.id)
                ? { ...page, archivedAt: archivedTimestamp }
                : page
            )
        }
        return current.filter(
          (page) => !updatedSet.has(page.id) && !missingSet.has(page.id)
        )
      }
      if (action === 'restore') {
        return current
          .filter((page) => !missingSet.has(page.id))
          .map((page) =>
            updatedSet.has(page.id) ? { ...page, archivedAt: null } : page
          )
      }
      return current.filter(
        (page) => !updatedSet.has(page.id) && !missingSet.has(page.id)
      )
    })

    setSelectedIds(new Set(failedSet))
    if (action !== 'delete') {
      pendingResultFocusRef.current = true
    }
    setLastResult({ outcome, pageMeta })
    setBusyAction(null)
    setBatchProgress(null)

    if (action === 'delete') {
      setConfirmDeleteOpen(false)
    }
  }

  function handleConfirmOpenChange(open: boolean) {
    if (!open && busyAction === 'delete') return
    setConfirmDeleteOpen(open)
  }

  const detailText =
    archivedCount > 0
      ? `${pluralPages(pages.length)} · ${archivedCount} archived`
      : pluralPages(pages.length)

  return (
    <section aria-labelledby={headingId}>
      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2} id={headingId}>
            Pages
          </CardTitle>
          <CardDescription>{detailText}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="border-line flex flex-wrap items-center justify-between gap-3 border-b pb-3">
            <div className="flex flex-wrap items-center gap-4">
              <label
                htmlFor={selectAllId}
                className="text-fg text-small inline-flex cursor-pointer items-center gap-2 select-none"
              >
                <input
                  ref={selectAllRef}
                  id={selectAllId}
                  type="checkbox"
                  checked={allSelected}
                  disabled={pages.length === 0}
                  aria-disabled={busy || loadingPages || undefined}
                  onChange={toggleSelectAll}
                  className={checkboxClass}
                />
                <span>Select all</span>
              </label>

              <label
                htmlFor={showArchivedId}
                className="text-fg text-small inline-flex cursor-pointer items-center gap-2 select-none"
              >
                <input
                  ref={showArchivedRef}
                  id={showArchivedId}
                  type="checkbox"
                  checked={showArchived}
                  aria-disabled={busy || loadingPages || undefined}
                  onChange={(event) =>
                    void handleToggleShowArchived(event.currentTarget.checked)
                  }
                  className={checkboxClass}
                />
                <span>Show archived</span>
              </label>

              <span
                className="text-fg-muted text-caption tabular-nums"
                aria-live="polite"
              >
                {loadingPages ? (
                  <Spinner aria-label="Loading pages" />
                ) : batchProgress && batchProgress.totalBatches > 1 ? (
                  `Batch ${batchProgress.completedBatches} of ${batchProgress.totalBatches}…`
                ) : (
                  `${selectedCount} selected`
                )}
              </span>
            </div>

            <div
              className="flex flex-wrap items-center gap-2"
              role="group"
              aria-label="Bulk page actions"
            >
              <Button
                variant="secondary"
                size="sm"
                loading={busyAction === 'archive'}
                disabled={selectedActiveCount === 0}
                aria-disabled={busy || loadingPages || undefined}
                onClick={() => {
                  if (busy || loadingPages) return
                  void runBulkAction('archive')
                }}
              >
                Archive
              </Button>

              <Button
                variant="secondary"
                size="sm"
                loading={busyAction === 'restore'}
                disabled={selectedArchivedCount === 0}
                aria-disabled={busy || loadingPages || undefined}
                onClick={() => {
                  if (busy || loadingPages) return
                  void runBulkAction('restore')
                }}
              >
                Restore
              </Button>

              <button
                ref={deleteTriggerRef}
                type="button"
                disabled={selectedCount === 0}
                aria-disabled={busy || loadingPages || undefined}
                onClick={() => {
                  if (busy || loadingPages) return
                  setConfirmDeleteOpen(true)
                }}
                className={cn(
                  buttonVariants({ variant: 'outline', size: 'sm' }),
                  'border-bad/40 text-bad hover:bg-bad-soft hover:border-bad/60'
                )}
              >
                Delete permanently
              </button>
            </div>
          </div>

          {loadError ? (
            <div className="mt-3">
              <Callout
                tone="negative"
                role="alert"
                label="Docs pages could not be loaded"
              >
                {loadError}
              </Callout>
            </div>
          ) : null}

          {lastResult ? (
            <div
              ref={resultRegionRef}
              tabIndex={-1}
              role="status"
              aria-live="polite"
              className="border-line bg-raised focus-visible:outline-info mt-3 rounded-lg border p-3 outline-none focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-fg text-small font-medium">
                  {buildResultSummary(lastResult.outcome)}
                </p>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setLastResult(null)}
                >
                  Dismiss
                </Button>
              </div>
              {lastResult.outcome.error ? (
                <p role="alert" className="text-bad text-caption mt-1">
                  {lastResult.outcome.error.message}
                </p>
              ) : null}
              <ul
                aria-label="Bulk action results"
                className="divide-line mt-2 max-h-60 divide-y overflow-y-auto"
              >
                {lastResult.outcome.updated.map((id) => {
                  const meta = lastResult.pageMeta[id]
                  return (
                    <li
                      key={`updated:${id}`}
                      data-result="updated"
                      className="text-small flex flex-wrap items-center justify-between gap-2 py-1.5"
                    >
                      <span className="min-w-0 truncate">
                        <span className="text-fg font-medium">
                          {meta?.title ?? id}
                        </span>
                        {meta ? (
                          <span className="text-fg-muted text-caption ml-2 font-mono">
                            {meta.key}
                          </span>
                        ) : null}
                      </span>
                      <Badge variant="dot" tone="positive">
                        {actionPastTense(lastResult.outcome.action)}
                      </Badge>
                    </li>
                  )
                })}
                {lastResult.outcome.missing.map((id) => {
                  const meta = lastResult.pageMeta[id]
                  return (
                    <li
                      key={`missing:${id}`}
                      data-result="missing"
                      className="text-small flex flex-wrap items-center justify-between gap-2 py-1.5"
                    >
                      <span className="min-w-0 truncate">
                        <span className="text-fg font-medium">
                          {meta?.title ?? id}
                        </span>
                        {meta ? (
                          <span className="text-fg-muted text-caption ml-2 font-mono">
                            {meta.key}
                          </span>
                        ) : null}
                      </span>
                      <Badge variant="dot" tone="warning">
                        Missing
                      </Badge>
                    </li>
                  )
                })}
                {lastResult.outcome.unchanged.map((id) => {
                  const meta = lastResult.pageMeta[id]
                  return (
                    <li
                      key={`unchanged:${id}`}
                      data-result="unchanged"
                      className="text-small flex flex-wrap items-center justify-between gap-2 py-1.5"
                    >
                      <span className="min-w-0 truncate">
                        <span className="text-fg font-medium">
                          {meta?.title ?? id}
                        </span>
                        {meta ? (
                          <span className="text-fg-muted text-caption ml-2 font-mono">
                            {meta.key}
                          </span>
                        ) : null}
                      </span>
                      <Badge variant="dot" tone="neutral">
                        {lastResult.outcome.action === 'archive'
                          ? 'Already archived'
                          : 'Already active'}
                      </Badge>
                    </li>
                  )
                })}
                {lastResult.outcome.failed.map((id) => {
                  const meta = lastResult.pageMeta[id]
                  return (
                    <li
                      key={`failed:${id}`}
                      data-result="failed"
                      className="text-small flex flex-wrap items-center justify-between gap-2 py-1.5"
                    >
                      <span className="min-w-0 truncate">
                        <span className="text-fg font-medium">
                          {meta?.title ?? id}
                        </span>
                        {meta ? (
                          <span className="text-fg-muted text-caption ml-2 font-mono">
                            {meta.key}
                          </span>
                        ) : null}
                      </span>
                      <Badge variant="dot" tone="negative">
                        Failed
                      </Badge>
                    </li>
                  )
                })}
              </ul>
            </div>
          ) : null}

          <div aria-busy={loadingPages || busy}>
            {pages.length === 0 ? (
              <p className="text-fg-muted text-small py-8">
                {showArchived
                  ? 'No documentation pages found.'
                  : 'No active documentation pages.'}
              </p>
            ) : (
              <ul
                aria-label="Documentation pages"
                className="divide-line mt-1 divide-y"
              >
                {pages.map((page) => {
                  const archived = isDocsPageArchived(page)
                  const checked = selectedIds.has(page.id)
                  const checkboxId = `${idPrefix}-page-${page.id}`
                  return (
                    <li
                      key={page.id}
                      data-page-id={page.id}
                      data-archived={archived ? 'true' : 'false'}
                      className={cn(
                        'flex flex-wrap items-start justify-between gap-3 px-2 py-3',
                        archived && 'bg-track/40'
                      )}
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <input
                          id={checkboxId}
                          type="checkbox"
                          checked={checked}
                          aria-disabled={busy || loadingPages || undefined}
                          onChange={() => toggleRow(page.id)}
                          className={cn(checkboxClass, 'mt-0.5')}
                        />
                        <label htmlFor={checkboxId} className="sr-only">
                          Select {page.title}
                        </label>
                        <div className="min-w-0">
                          {archived ? (
                            <span className="text-fg-muted text-small block font-medium line-through">
                              {page.title}
                            </span>
                          ) : (
                            <Link
                              href={docsPageHref(base, page.key)}
                              className={cn(linkClass, 'text-small block')}
                            >
                              {page.title}
                            </Link>
                          )}
                          <p className="text-fg-muted text-caption mt-0.5 font-mono break-all">
                            {page.key}
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        <Badge variant="dot" tone="neutral">
                          {page.mode}
                        </Badge>
                        {archived ? (
                          <Badge variant="dot" tone="warning">
                            {page.archivedAt
                              ? `Archived ${formatArchivedDate(page.archivedAt)}`
                              : 'Archived'}
                          </Badge>
                        ) : null}
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </CardContent>
      </Card>

      <Dialog open={confirmDeleteOpen} onOpenChange={handleConfirmOpenChange}>
        <DialogContent
          initialFocus={cancelDeleteRef}
          finalFocus={resolveDialogFinalFocus}
          className="motion-reduce:animate-none motion-reduce:duration-0"
        >
          <DialogHeader>
            <DialogTitle>
              Delete {pluralPages(selectedCount)} permanently?
            </DialogTitle>
            <DialogDescription>
              This permanently deletes {pluralPages(selectedCount)} and their
              revision history. This action cannot be undone.
            </DialogDescription>
          </DialogHeader>

          {selectedPages.length > 0 ? (
            <ul
              aria-label="Pages to delete"
              className="border-line bg-card text-caption max-h-40 space-y-1 overflow-y-auto rounded-md border p-2.5"
            >
              {selectedPages.slice(0, 5).map((page) => (
                <li
                  key={page.id}
                  className="flex items-center justify-between gap-2"
                >
                  <span className="text-fg truncate font-medium">
                    {page.title}
                  </span>
                  <span className="text-fg-muted shrink-0 font-mono">
                    {page.key}
                  </span>
                </li>
              ))}
              {selectedPages.length > 5 ? (
                <li className="text-fg-muted">
                  and {selectedPages.length - 5} more
                </li>
              ) : null}
            </ul>
          ) : null}

          <DialogFooter>
            <button
              ref={cancelDeleteRef}
              type="button"
              disabled={busyAction === 'delete'}
              onClick={() => setConfirmDeleteOpen(false)}
              className={buttonVariants({ variant: 'secondary' })}
            >
              Cancel
            </button>
            <Button
              type="button"
              variant={null}
              size={null}
              // Several batches show their count instead of the ring.
              loading={
                busyAction === 'delete' &&
                !(batchProgress && batchProgress.totalBatches > 1)
              }
              disabled={busyAction === 'delete' || selectedCount === 0}
              onClick={() => void runBulkAction('delete', true)}
              className={cn(
                buttonVariants(),
                'bg-bad hover:bg-bad/90 text-fg-inverse'
              )}
            >
              {busyAction === 'delete' &&
              batchProgress &&
              batchProgress.totalBatches > 1
                ? `Deleting (${batchProgress.completedBatches}/${batchProgress.totalBatches})…`
                : 'Delete permanently'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}
