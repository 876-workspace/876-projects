'use client'

import Link from 'next/link'
import { useState, type ComponentProps } from 'react'
import { Callout } from '@/design-system/data/callout'
import { buttonVariants } from '@/design-system/primitives/button'
import { IssueCoreForm } from './issue-core-form.js'
import {
  getSelectionDraft,
  removeSelectionDraft,
} from './issue-selection-draft.js'

type Props = Pick<
  ComponentProps<typeof IssueCoreForm>,
  'projects' | 'workflowStates' | 'members'
> & {
  draftId: string
  source: {
    identifier: string
    projectId: string | null
    teamId: string | null
  }
  organizationId: string
  viewerId: string
}

export function SelectionIssueComposer({
  draftId,
  source,
  organizationId,
  viewerId,
  ...options
}: Props) {
  const [draft] = useState(() =>
    getSelectionDraft(draftId, source.identifier, organizationId, viewerId)
  )
  const [index, setIndex] = useState(0)
  const [created, setCreated] = useState<string[]>([])
  const back = `/issues/${encodeURIComponent(source.identifier)}`
  const row = draft?.rows[index]

  if (!draft)
    return (
      <Callout tone="negative" role="alert" label="Selection draft unavailable">
        Select the text again on{' '}
        <Link href={back} className="underline">
          {source.identifier}
        </Link>
        . Selected text is not retained after a full page reload.
      </Callout>
    )

  return (
    <div className="space-y-4">
      <p>
        Source:{' '}
        <Link href={back} className="underline">
          {source.identifier}
        </Link>
        . New issues stay in the source project and team.
      </p>
      {created.length ? (
        <div aria-live="polite">
          <p>
            {created.length}{' '}
            {created.length === 1 ? 'issue created' : 'issues created'}
          </p>
          <ul>
            {created.map((identifier) => (
              <li key={identifier}>
                <Link
                  className="underline"
                  href={`/issues/${encodeURIComponent(identifier)}`}
                >
                  {identifier}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {row ? (
        <>
          {draft.rows.length > 1 ? (
            <p role="status">
              Review draft {index + 1} of {draft.rows.length}
            </p>
          ) : null}
          <IssueCoreForm
            {...options}
            key={row.id}
            initialProjectId={source.projectId ?? undefined}
            selection={{
              draftId: row.id,
              issueRef: source.identifier,
              teamId: source.teamId,
              title: (row.text.split(/\r?\n/).find((line) => line.trim()) ?? '')
                .trim()
                .slice(0, 300),
              description: row.text,
            }}
            onCreated={(issue) => {
              setCreated((current) => [...current, issue.identifier])
              setIndex(index + 1)
              if (index + 1 === draft.rows.length) removeSelectionDraft(draftId)
            }}
          />
        </>
      ) : null}
      <Link
        href={back}
        className={buttonVariants({ variant: 'outline' })}
        onClick={() => removeSelectionDraft(draftId)}
      >
        {row
          ? created.length
            ? 'Discard remaining drafts'
            : 'Cancel'
          : 'Return to source'}
      </Link>
    </div>
  )
}
