import type { ReactNode } from 'react'

/**
 * Integrated detail rail: sticky fact rows with hairline separators, not a
 * stack of giant cards. Sits beside the primary content on desktop, stacks
 * below it on narrow screens.
 */
export function FactRail({ children }: { children: ReactNode }) {
  return (
    <aside className="min-w-0 lg:sticky lg:top-0 lg:w-[280px] lg:shrink-0">
      <div className="divide-line border-line bg-surface rounded-card divide-y border">
        {children}
      </div>
    </aside>
  )
}

export function FactRow({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  return (
    <div className="flex min-h-[34px] items-center justify-between gap-3 px-4 py-2">
      <dt className="text-fg-muted text-caption shrink-0">{label}</dt>
      <dd className="text-fg text-small min-w-0 text-right font-medium break-words">
        {children}
      </dd>
    </div>
  )
}
