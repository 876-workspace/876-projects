'use client'

import type { Issue } from '@876/projects/contracts'
import { useState } from 'react'

import { Pencil } from '@/components/ui/icons'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsInput } from '@/design-system/primitives/projects-input'

import { useIssuePropertyMutation } from './issue-property-mutation.js'

export function IssueTitleEditor({
  issue,
  revision,
}: {
  issue: Issue
  revision: number
}) {
  const { mutate, pending } = useIssuePropertyMutation(issue.identifier, revision)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(issue.title)
  const [titleError, setTitleError] = useState(false)
  const [serverTitle, setServerTitle] = useState(issue.title)

  if (serverTitle !== issue.title) {
    setServerTitle(issue.title)
    setDraft(issue.title)
    setEditing(false)
    setTitleError(false)
  }

  function startEditing() {
    setDraft(issue.title)
    setTitleError(false)
    setEditing(true)
  }

  function cancelEditing() {
    setDraft(issue.title)
    setTitleError(false)
    setEditing(false)
  }

  function saveTitle() {
    const title = draft.trim()
    if (title === '') {
      setTitleError(true)
      return
    }
    if (title === issue.title) {
      cancelEditing()
      return
    }
    setEditing(false)
    setTitleError(false)
    void mutate(
      { title },
      {
        onRollback: () => {
          setDraft(issue.title)
          setEditing(false)
        },
      }
    )
  }

  function handleBlur() {
    if (draft.trim() === '') {
      cancelEditing()
      return
    }
    saveTitle()
  }

  if (editing)
    return (
      <div className="flex min-w-0 flex-col gap-1">
        <ProjectsInput
          aria-label="Issue title"
          aria-invalid={titleError || undefined}
          value={draft}
          autoFocus
          disabled={pending}
          onChange={(event) => {
            setDraft(event.target.value)
            if (titleError) setTitleError(false)
          }}
          onBlur={handleBlur}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              saveTitle()
            } else if (event.key === 'Escape') {
              event.preventDefault()
              cancelEditing()
            }
          }}
          className="text-lg font-medium"
        />
        {titleError ? (
          <p role="alert" className="text-bad text-caption">
            Enter a title.
          </p>
        ) : null}
      </div>
    )

  return (
    <div className="flex min-w-0 items-start gap-1">
      <h1
        title={issue.title}
        onClick={startEditing}
        className="text-fg line-clamp-3 cursor-text text-xl leading-7 font-medium tracking-[-0.02em]"
      >
        {issue.title}
      </h1>
      <ProjectsButton
        variant="ghost"
        size="icon-sm"
        aria-label="Edit title"
        title="Edit title"
        onClick={startEditing}
        className="mt-0.5"
      >
        <Pencil aria-hidden="true" />
      </ProjectsButton>
    </div>
  )
}
