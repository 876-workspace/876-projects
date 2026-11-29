'use client'

import { useRouter } from 'next/navigation'
import { useRef, useState, type RefObject } from 'react'
import type { Issue } from '@876/projects/contracts'

import { toast } from '@/components/ui/components/sonner'
import {
  ProjectsDialog,
  ProjectsDialogContent,
  ProjectsDialogDescription,
  ProjectsDialogHeader,
  ProjectsDialogTitle,
} from '@/design-system/overlays/projects-dialog'
import { projectsButtonClass } from '@/design-system/primitives/projects-button'
import { ProjectsMenuItem } from '@/design-system/primitives/projects-menu'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { issuesClient } from '@/lib/client'

import {
  announceIssueAction,
  currentIssueRevision,
  recordIssueRevision,
} from './issue-property-mutation.js'
import { WorkItemCombobox } from './work-item-combobox.js'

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
  const triggerRef = useRef<HTMLButtonElement>(null)

  async function markDuplicate(canonicalIssueRef: string) {
    if (pending) return
    setPending(true)
    setError(null)
    const result = await issuesClient.markDuplicate(issue.identifier, {
      canonicalIssueRef,
      expectedRevision: currentIssueRevision(issue.identifier, issue.revision),
    })
    setPending(false)
    if (result.error || !result.data) {
      setError(
        result.error?.message ?? 'The issue could not be marked as duplicate.'
      )
      return
    }
    recordIssueRevision(issue.identifier, result.data.duplicate.revision)
    setOpen(false)
    const message = `Marked ${result.data.duplicate.identifier} as a duplicate of ${result.data.canonical.identifier}.`
    toast.success(message)
    announceIssueAction(message)
    router.refresh()
  }

  return (
    <>
      {showTrigger ? (
        variant === 'menu-item' ? (
          <ProjectsMenuItem onClick={() => setOpen(true)}>
            Mark as duplicate…
          </ProjectsMenuItem>
        ) : (
          <button
            ref={triggerRef}
            type="button"
            className={projectsButtonClass('ghost', 'sm')}
            onClick={() => setOpen(true)}
          >
            Mark as duplicate…
          </button>
        )
      ) : null}
      <ProjectsDialog
        open={open}
        onOpenChange={(next) => {
          if (!next) {
            setOpen(false)
            setError(null)
          }
        }}
      >
        <ProjectsDialogContent finalFocus={returnFocusRef ?? triggerRef}>
          <ProjectsDialogHeader>
            <ProjectsDialogTitle>Mark as duplicate</ProjectsDialogTitle>
            <ProjectsDialogDescription>
              Pick the issue that should remain canonical. This issue keeps its
              history and moves to a canceled state when the workspace has one.
            </ProjectsDialogDescription>
          </ProjectsDialogHeader>
          {error ? (
            <ProjectsNotice
              title="The issue could not be marked as duplicate"
              description={error}
            />
          ) : null}
          <WorkItemCombobox
            projectId={issue.projectId}
            excludedIds={[issue.id]}
            autoFocus
            label="Canonical issue"
            placeholder="Search for the canonical issue…"
            onSelect={(item) => void markDuplicate(item.identifier)}
          />
        </ProjectsDialogContent>
      </ProjectsDialog>
    </>
  )
}
