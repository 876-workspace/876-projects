'use client'

import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/design-system/primitives/button'
import {
  readIssueSelection,
  saveSelectionDraft,
} from './issue-selection-draft.js'

export function IssueSelectionAction({
  issueRef,
  organizationId,
  viewerId,
  children,
}: {
  issueRef: string
  organizationId: string
  viewerId: string
  children: ReactNode
}) {
  const root = useRef<HTMLDivElement>(null)
  const instructions = useId()
  const router = useRouter()
  const [selection, setSelection] =
    useState<ReturnType<typeof readIssueSelection>>(null)
  useEffect(() => {
    function read() {
      if (!root.current) return
      const next = readIssueSelection(root.current, window.getSelection())
      if (next) setSelection(next)
    }
    const clearOutside = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !root.current?.parentElement?.contains(event.target)
      )
        setSelection(null)
    }
    document.addEventListener('selectionchange', read)
    document.addEventListener('pointerdown', clearOutside)
    return () => {
      document.removeEventListener('selectionchange', read)
      document.removeEventListener('pointerdown', clearOutside)
    }
  }, [])

  function compose(texts: string[]) {
    const id = crypto.randomUUID()
    saveSelectionDraft({
      id,
      source: issueRef,
      organizationId,
      viewerId,
      rows: texts.map((text) => ({
        id: crypto.randomUUID(),
        text: text.slice(0, 10000),
      })),
    })
    const query = new URLSearchParams({ fromIssue: issueRef, selection: id })
    router.push(`/issues/new?${query}`)
    setSelection(null)
  }

  return (
    <div
      onKeyDown={(event) => {
        if (event.key === 'Escape') setSelection(null)
      }}
    >
      <div
        ref={root}
        onPointerDown={() => setSelection(null)}
        tabIndex={0}
        aria-describedby={instructions}
      >
        {children}
      </div>
      <p id={instructions} className="sr-only">
        Select text here to create a linked issue. Tab to the review button once
        text is selected.
      </p>
      {selection ? (
        <div className="mt-2 flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => compose([selection.text])}
          >
            Review issue from selection
          </Button>
          {selection.checklist.length > 1 ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => compose(selection.checklist.slice(0, 25))}
            >
              Review {Math.min(25, selection.checklist.length)} checklist drafts
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
