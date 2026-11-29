'use client'

import { useRef, useState, type KeyboardEvent } from 'react'
import { request } from '@/lib/client/request'
import { DecisionCard, type DecisionCardState } from './decision-card'
import type { ResolvedDecision } from './decision-card'
import { useDecisionContext } from './decision-context'

export type DecisionChipProps = {
  planKey: string
  number: number
  label: string
}

/** A pill for a decision mention that shows its card on hover, focus or tap. */
export function DecisionChip({ planKey, number, label }: DecisionChipProps) {
  const { projectId } = useDecisionContext()
  const [open, setOpen] = useState(false)
  const [state, setState] = useState<DecisionCardState>({ kind: 'loading' })
  const requested = useRef(false)
  const button = useRef<HTMLButtonElement>(null)

  if (!projectId) return <span>{label}</span>

  async function load(project: string) {
    if (requested.current) return
    requested.current = true
    const query = new URLSearchParams({
      planKey,
      number: String(number),
      projectId: project,
    })
    const result = await request<ResolvedDecision>(
      `/api/decisions/resolve?${query}`
    )
    setState(
      result.error || !result.data
        ? { kind: 'unavailable' }
        : { kind: 'loaded', decision: result.data }
    )
  }

  function show() {
    if (!projectId) return
    setOpen(true)
    void load(projectId)
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Escape' || !open) return
    setOpen(false)
    button.current?.focus()
  }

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
        aria-label={`Decision ${label}`}
        aria-expanded={open}
        onFocus={show}
        onClick={() => (open ? setOpen(false) : show())}
        className="border-line bg-surface focus-visible:outline-info inline-flex items-center rounded-full border px-2 text-xs font-medium focus-visible:outline-2"
      >
        {label}
      </button>
      {open ? (
        <span
          role="dialog"
          aria-label={`Decision ${label} details`}
          className="border-line bg-surface text-fg shadow-pop rounded-tile absolute top-full left-0 z-50 mt-1 block w-72 max-w-[calc(100vw-2rem)] border p-3"
        >
          <DecisionCard state={state} />
        </span>
      ) : null}
    </span>
  )
}
