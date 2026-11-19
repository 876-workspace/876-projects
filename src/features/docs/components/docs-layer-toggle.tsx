'use client'

import { useRef, type KeyboardEvent } from 'react'

import type { DocsLayerMode } from '../docs-layers.js'
import { useDocsLayerState } from './docs-layer-context.js'

const OPTIONS: readonly { value: DocsLayerMode; label: string }[] = [
  { value: 'using', label: 'Using it' },
  { value: 'built', label: "How it's built" },
]

/**
 * Accessible "Using it / How it's built" button group (D04, spec §1, §3, §5.4).
 * Switches between the reader flow ("Using it") and expanded technical details
 * + Internals navigation ("How it's built"), persisting to `localStorage` and
 * `?view=built` via `history.replaceState`.
 */
export function DocsLayerToggle({ className = '' }: { className?: string }) {
  const { mode, setMode } = useDocsLayerState()
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([])

  function onKeyDown(index: number, event: KeyboardEvent<HTMLButtonElement>) {
    const count = OPTIONS.length
    if (event.key === 'ArrowRight') {
      event.preventDefault()
      const nextIndex = (index + 1) % count
      buttonRefs.current[nextIndex]?.focus()
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault()
      const prevIndex = (index - 1 + count) % count
      buttonRefs.current[prevIndex]?.focus()
    }
  }

  return (
    <div
      role="group"
      aria-label="Documentation detail level"
      data-testid="docs-layer-toggle"
      data-layer-mode={mode}
      className={`border-line bg-fg/[0.03] inline-flex shrink-0 items-center rounded-md border p-0.5 ${className}`.trim()}
    >
      {OPTIONS.map((option, index) => {
        const active = mode === option.value
        return (
          <button
            key={option.value}
            ref={(node) => {
              buttonRefs.current[index] = node
            }}
            type="button"
            aria-pressed={active}
            onClick={() => setMode(option.value)}
            onKeyDown={(event) => onKeyDown(index, event)}
            className={`focus-visible:outline-info text-caption cursor-pointer rounded px-2 py-1 font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 ${
              active
                ? 'bg-surface text-fg shadow-xs'
                : 'text-fg-muted hover:text-fg'
            }`}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
