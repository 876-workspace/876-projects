'use client'

import { useRef, useState, type KeyboardEvent } from 'react'
import { client } from '@/lib/client'
import { findingMentionKind } from '@876/projects/finding-mentions'
import type { ReviewFinding } from '@876/projects/reviews'
import { FindingCard, type FindingCardState } from './finding-card'
import { useFindingContext } from './finding-context'
import { findingLabel } from './review-labels'

export type FindingChipProps = { reference: string }

/** A pill for a finding mention that shows its card on hover, focus or tap. */
export function FindingChip({ reference }: FindingChipProps) {
  const { findings, canRead } = useFindingContext()
  const kind = findingMentionKind(reference)
  const local = findings.find((finding) =>
    kind === 'label'
      ? findingLabel(finding.position).toLowerCase() === reference.toLowerCase()
      : finding.id === reference
  )
  const [open, setOpen] = useState(false)
  const [fetched, setFetched] = useState<FindingCardState>({ kind: 'loading' })
  const requested = useRef(false)
  const button = useRef<HTMLButtonElement>(null)

  // A label only means something inside its Execution; without the finding in
  // context there is nothing to show. Ids are fetched when the viewer opens them.
  if (!canRead || (!local && kind === 'label')) return <span>{reference}</span>

  const state: FindingCardState = local
    ? { kind: 'loaded', finding: local }
    : fetched

  async function load() {
    if (local || requested.current) return
    requested.current = true
    const result = await client.reviews.retrieveFinding(reference)
    setFetched(
      result.error || !result.data
        ? { kind: 'unavailable' }
        : { kind: 'loaded', finding: result.data as ReviewFinding }
    )
  }

  function show() {
    setOpen(true)
    void load()
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Escape' || !open) return
    setOpen(false)
    button.current?.focus()
  }

  const text = local
    ? `${reference.toUpperCase()} · ${local.severity} · ${local.status}`
    : reference

  return (
    <span
      className="relative inline-block"
      onMouseEnter={show}
      onMouseLeave={() => setOpen(false)}
      onKeyDown={onKeyDown}
    >
      <button
        ref={button}
        type="button"
        aria-label={`Finding ${reference}`}
        aria-expanded={open}
        onFocus={show}
        onClick={() => (open ? setOpen(false) : show())}
        className="border-line bg-surface focus-visible:outline-info inline-flex items-center rounded-full border px-2 text-xs font-medium focus-visible:outline-2"
      >
        {text}
      </button>
      {open ? (
        <span
          role="dialog"
          aria-label={`Finding ${reference} details`}
          className="border-line bg-surface text-fg shadow-pop rounded-tile absolute top-full left-0 z-50 mt-1 block w-72 max-w-[calc(100vw-2rem)] border p-3"
        >
          <FindingCard state={state} />
        </span>
      ) : null}
    </span>
  )
}
