'use client'

import { useRouter } from 'next/navigation'
import { useRef, useState, type RefObject } from 'react'
import type {
  DuplicateEvidencePreview,
  DuplicateEvidenceResult,
  DuplicateEvidenceSelection,
  Issue,
} from '@876/projects/contracts'

import { toast } from '@/components/ui/components/sonner'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button, buttonVariants } from '@/design-system/primitives/button'
import { issuesClient } from '@/lib/client'
import { request } from '@/lib/client/request'

import {
  announceIssueAction,
  currentIssueRevision,
  recordIssueRevision,
} from './issue-property-mutation.js'
import { WorkItemCombobox } from './work-item-combobox.js'
import { DropdownMenuItem } from '@/design-system/overlays/dropdown-menu'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/design-system/overlays/dialog'
import { Callout } from '@/design-system/data/callout'

type Props = {
  issue: Pick<Issue, 'id' | 'identifier' | 'projectId' | 'revision'>
  variant?: 'button' | 'menu-item'
  open?: boolean
  onOpenChange?: (open: boolean) => void
  showTrigger?: boolean
  returnFocusRef?: RefObject<HTMLElement | null>
}

/**
 * Marks this issue as a duplicate of a canonical issue. Nothing is deleted;
 * the server records the directed relation and moves the duplicate to the
 * tenant's canceled state when one exists.
 */
export function IssueDuplicateAction({
  issue,
  variant = 'button',
  open: controlledOpen,
  onOpenChange,
  showTrigger = true,
  returnFocusRef,
}: Props) {
  const router = useRouter()
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false)
  const open = controlledOpen ?? uncontrolledOpen
  const setOpen = (next: boolean) => {
    if (controlledOpen === undefined) setUncontrolledOpen(next)
    onOpenChange?.(next)
  }
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [preview, setPreview] = useState<
    (DuplicateEvidencePreview & { filesAvailable?: boolean }) | null
  >(null)
  const [selected, setSelected] = useState<DuplicateEvidenceSelection[]>([])
  const [evidenceResult, setEvidenceResult] =
    useState<DuplicateEvidenceResult | null>(null)
  const busy = useRef(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const endpoint = `/api/issues/${encodeURIComponent(issue.identifier)}/duplicate-evidence`

  async function review(canonicalIssueRef: string) {
    if (busy.current) return
    busy.current = true
    setPending(true)
    setError(null)
    setPreview(null)
    setSelected([])
    setEvidenceResult(null)
    try {
      const response = await request<
        DuplicateEvidencePreview & { filesAvailable?: boolean }
      >(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ canonicalIssueRef }),
      })
      if (!response.data)
        setError(
          response.error?.message ?? 'The selected Issue could not be reviewed.'
        )
      else setPreview(response.data)
    } catch {
      setError('The selected Issue could not be reviewed.')
    } finally {
      setPending(false)
      busy.current = false
    }
  }

  async function apply(carryEvidence: boolean) {
    if (!preview || busy.current || (carryEvidence && !selected.length)) return
    busy.current = true
    setPending(true)
    setError(null)
    let marked = preview.marked
    try {
      if (!marked) {
        const result = await issuesClient.markDuplicate(issue.identifier, {
          canonicalIssueRef: preview.canonicalId,
          expectedRevision: currentIssueRevision(
            issue.identifier,
            issue.revision
          ),
        })
        if (result.error || !result.data) {
          setError(
            result.error?.message ??
              'The Issue could not be marked as duplicate.'
          )
          return
        }
        marked = true
        recordIssueRevision(issue.identifier, result.data.duplicate.revision)
        setPreview({ ...preview, marked: true })
        const message = `Marked ${result.data.duplicate.identifier} as a duplicate of ${result.data.canonical.identifier}.`
        toast.success(message)
        announceIssueAction(message)
      }
      if (!carryEvidence) {
        setOpen(false)
        router.refresh()
        return
      }
      const result = await request<DuplicateEvidenceResult>(endpoint, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          canonicalIssueRef: preview.canonicalId,
          selection: selected,
        }),
      })
      if (!result.data) {
        setError(
          result.error?.message ??
            'The duplicate is marked, but its evidence could not be linked. You can retry.'
        )
        return
      }
      setEvidenceResult(result.data)
      // Keep only skipped references available for another attempt.
      setSelected(
        result.data.skipped.map(({ kind, referenceId }) => ({
          kind,
          referenceId,
        }))
      )
    } catch {
      setError(
        marked
          ? 'The duplicate is marked, but its evidence could not be linked. You can retry.'
          : 'The Issue could not be marked as duplicate.'
      )
    } finally {
      setPending(false)
      busy.current = false
    }
  }

  return (
    <>
      {showTrigger ? (
        variant === 'menu-item' ? (
          <DropdownMenuItem onClick={() => setOpen(true)}>
            Mark as duplicate…
          </DropdownMenuItem>
        ) : (
          <button
            ref={triggerRef}
            type="button"
            className={buttonVariants({ variant: 'ghost', size: 'sm' })}
            onClick={() => setOpen(true)}
          >
            Mark as duplicate…
          </button>
        )
      ) : null}
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next) {
            setOpen(false)
            setError(null)
          }
        }}
      >
        <DialogContent finalFocus={returnFocusRef ?? triggerRef}>
          <DialogHeader>
            <DialogTitle>Mark as duplicate</DialogTitle>
            <DialogDescription>
              Pick the canonical Issue, then review what to keep with it. The
              duplicate and its history remain, and the duplicate moves to a
              canceled state when one exists.
            </DialogDescription>
          </DialogHeader>
          {error ? (
            <Callout
              tone="negative"
              role="alert"
              label="Duplicate action needs attention"
            >
              {error}
            </Callout>
          ) : null}
          {!preview ? (
            <WorkItemCombobox
              projectId={issue.projectId}
              excludedIds={[issue.id]}
              autoFocus
              label="Canonical issue"
              placeholder="Search for the canonical issue…"
              onSelect={(item) => void review(item.identifier)}
            />
          ) : (
            <div className="space-y-3">
              <p>
                Canonical Issue: <strong>{preview.canonicalIdentifier}</strong>
              </p>
              {preview.marked ? (
                <p role="status">The duplicate relationship is saved.</p>
              ) : null}
              {!preview.canConsolidate ? (
                <p>
                  These Issues cannot safely share evidence. You can mark the
                  duplicate without moving anything.
                </p>
              ) : null}
              {preview.filesAvailable === false ? (
                <p>
                  Storage could not be checked. File references are excluded for
                  now.
                </p>
              ) : null}
              {preview.canConsolidate && preview.items.length ? (
                <fieldset
                  disabled={pending}
                  className="grid max-h-48 gap-2 overflow-y-auto"
                >
                  <legend>Evidence to reference on the canonical Issue</legend>
                  {preview.items.map((item) => {
                    const matches = (entry: DuplicateEvidenceSelection) =>
                      entry.kind === item.kind &&
                      entry.referenceId === item.referenceId
                    return (
                      <label
                        key={`${item.kind}:${item.referenceId}`}
                        className="flex items-center gap-2"
                      >
                        <input
                          type="checkbox"
                          checked={selected.some(matches)}
                          disabled={
                            selected.length >= 50 && !selected.some(matches)
                          }
                          onChange={(event) => {
                            const checked = event.target.checked
                            setSelected((current) =>
                              checked
                                ? [
                                    ...current,
                                    {
                                      kind: item.kind,
                                      referenceId: item.referenceId,
                                    },
                                  ]
                                : current.filter((entry) => !matches(entry))
                            )
                          }}
                        />
                        <span>{item.name}</span>
                      </label>
                    )
                  })}
                </fieldset>
              ) : preview.canConsolidate ? (
                <p>No accessible evidence to reference.</p>
              ) : null}
              {evidenceResult ? (
                <div role="status" className="space-y-1">
                  <p>
                    {evidenceResult.added} linked ·{' '}
                    {evidenceResult.alreadyPresent} already present ·{' '}
                    {evidenceResult.skipped.length} skipped.
                  </p>
                  {evidenceResult.skipped.map((item) => (
                    <p key={`${item.kind}:${item.referenceId}`}>
                      {preview.items.find(
                        (original) =>
                          original.kind === item.kind &&
                          original.referenceId === item.referenceId
                      )?.name ?? 'Evidence'}
                      : {item.reason}
                    </p>
                  ))}
                </div>
              ) : null}
              <div className="flex flex-wrap gap-2">
                {!preview.marked ? (
                  <>
                    <ActionButton
                      type="button"
                      variant="outline"
                      busy={pending}
                      onClick={() => apply(false)}
                    >
                      Mark duplicate only
                    </ActionButton>
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={pending}
                      onClick={() => {
                        setPreview(null)
                        setSelected([])
                        setError(null)
                      }}
                    >
                      Choose a different Issue
                    </Button>
                  </>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={pending}
                    onClick={() => {
                      setOpen(false)
                      router.refresh()
                    }}
                  >
                    Done
                  </Button>
                )}
                {preview.canConsolidate && preview.items.length ? (
                  <ActionButton
                    type="button"
                    busy={pending}
                    disabled={!selected.length}
                    onClick={() => apply(true)}
                  >
                    {preview.marked
                      ? 'Link selected evidence'
                      : 'Mark and link selected evidence'}
                  </ActionButton>
                ) : null}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
