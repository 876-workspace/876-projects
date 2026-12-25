'use client'

import Link from 'next/link'
import { useRef, useState } from 'react'
import type { Issue } from '@876/projects/contracts'

import { buttonVariants } from '@/design-system/primitives/button'

import { useIssuePropertyMutation } from './issue-property-mutation.js'
import { WorkItemCombobox } from './work-item-combobox.js'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button } from '@/design-system/primitives/button'

/** Changes or removes the parent from the issue details rail. */
export function IssueParentControl({
  issueRef,
  issueId,
  projectId,
  revision,
  canEdit,
  parentIssue,
}: {
  issueRef: string
  issueId: string
  projectId: string | null
  revision: number
  canEdit: boolean
  parentIssue: Issue | null
}) {
  const { mutate, pending } = useIssuePropertyMutation(issueRef, revision)
  const [picking, setPicking] = useState(false)
  const restoreFocus = useRef(false)

  function closePicker() {
    restoreFocus.current = true
    setPicking(false)
  }

  async function setParent(parentIssueId: string | null) {
    const saved = await mutate(
      { parentIssueId },
      { inverse: { parentIssueId: parentIssue?.id ?? null } }
    )
    if (saved && picking) closePicker()
  }

  if (!canEdit) {
    return parentIssue ? (
      <Link
        href={`/issues/${encodeURIComponent(parentIssue.identifier)}`}
        title={`${parentIssue.identifier} — ${parentIssue.title}`}
        className="focus-visible:outline-info rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        {parentIssue.identifier}
      </Link>
    ) : (
      <span className="text-fg-muted">No parent</span>
    )
  }

  return (
    <div className="flex min-w-0 flex-col items-end gap-1">
      {picking ? (
        <div className="flex w-full min-w-0 items-center gap-1">
          <WorkItemCombobox
            projectId={projectId}
            excludedIds={[issueId]}
            autoFocus
            label="Search for a parent issue"
            onSelect={(item) => void setParent(item.id)}
            onEscape={closePicker}
          />
          <Button type="button" variant="ghost" size="sm" onClick={closePicker}>
            Cancel
          </Button>
        </div>
      ) : (
        <div className="flex min-w-0 items-center justify-end gap-2">
          {parentIssue ? (
            <Link
              href={`/issues/${encodeURIComponent(parentIssue.identifier)}`}
              title={`${parentIssue.identifier} — ${parentIssue.title}`}
              className="focus-visible:outline-info min-w-0 truncate rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              {parentIssue.identifier}
            </Link>
          ) : (
            <span className="text-fg-muted">No parent</span>
          )}
          <button
            ref={(element) => {
              if (element && restoreFocus.current) {
                element.focus()
                restoreFocus.current = false
              }
            }}
            type="button"
            className={buttonVariants({ variant: 'ghost', size: 'sm' })}
            disabled={pending}
            onClick={() => setPicking(true)}
          >
            {parentIssue ? 'Change' : 'Set parent'}
          </button>
          {parentIssue ? (
            <ActionButton
              type="button"
              variant="ghost"
              size="sm"
              busy={pending}
              onClick={() => void setParent(null)}
            >
              Remove parent
            </ActionButton>
          ) : null}
        </div>
      )}
    </div>
  )
}
