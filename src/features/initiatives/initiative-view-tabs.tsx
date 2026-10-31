'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useRef, type KeyboardEvent } from 'react'

export type InitiativeTab = { id: string; label: string; href: string }

/**
 * View tabs. Each tab is a link, so it works without script and opens in a new
 * tab; the tablist semantics and arrow-key roving follow the ARIA pattern.
 */
export function InitiativeViewTabs({
  tabs,
  activeId,
  panelId,
}: {
  tabs: readonly InitiativeTab[]
  activeId: string
  panelId: string
}) {
  const router = useRouter()
  const refs = useRef<Array<HTMLAnchorElement | null>>([])

  function onKeyDown(event: KeyboardEvent, index: number) {
    const last = tabs.length - 1
    const next =
      event.key === 'ArrowRight'
        ? (index + 1) % tabs.length
        : event.key === 'ArrowLeft'
          ? (index - 1 + tabs.length) % tabs.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : null
    if (next === null) return
    event.preventDefault()
    refs.current[next]?.focus()
    router.push(tabs[next]!.href)
  }

  return (
    <div
      role="tablist"
      aria-label="Initiative views"
      className="-mx-1 flex gap-1 overflow-x-auto px-1"
    >
      {tabs.map((tab, index) => {
        const selected = tab.id === activeId
        return (
          <Link
            key={tab.id}
            id={`initiative-tab-${tab.id}`}
            ref={(node) => {
              refs.current[index] = node
            }}
            role="tab"
            href={tab.href}
            aria-selected={selected}
            aria-controls={panelId}
            tabIndex={selected ? 0 : -1}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={`focus-visible:outline-info text-small inline-flex min-h-11 shrink-0 items-center rounded-full px-4 font-medium focus-visible:outline-2 ${
              selected
                ? 'bg-fg/[0.08] text-fg'
                : 'text-fg-muted hover:text-fg'
            }`}
          >
            {tab.label}
          </Link>
        )
      })}
    </div>
  )
}
