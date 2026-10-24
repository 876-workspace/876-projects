import type { ReactNode } from 'react'

/**
 * Integrated detail rail: sticky fact rows with hairline separators, not a
 * stack of giant cards. Sits beside the primary content on desktop, stacks
 * below it on narrow screens.
 */
export function FactRail({ children }: { children: ReactNode }) {
  return (
    <aside className="min-w-0 lg:sticky lg:top-6 lg:w-[300px] lg:shrink-0 lg:self-start">
      <div className="projects-card divide-line px-card divide-y py-2">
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
    <div className="flex min-h-10 items-center justify-between gap-3 py-2">
      <dt className="text-fg-subtle text-caption shrink-0">{label}</dt>
      <dd className="text-fg text-small min-w-0 text-right break-words">
        {children}
      </dd>
    </div>
  )
}
