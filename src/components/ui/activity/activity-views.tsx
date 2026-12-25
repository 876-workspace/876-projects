import Link from 'next/link'

import { cn } from '../lib/utils'
import type { ActivityViewTab } from './types'

const TAB_CLASS =
  'relative inline-flex items-center border-b-2 px-3 py-3 text-[0.8125rem] font-medium whitespace-nowrap transition-all sm:py-2.5'

/** Views of one history as links, so each view is a server-rendered page. */
export function ActivityViewTabs({
  tabs,
  'aria-label': ariaLabel = 'Activity views',
}: {
  tabs: readonly ActivityViewTab[]
  'aria-label'?: string
}) {
  return (
    <nav
      aria-label={ariaLabel}
      className="no-scrollbar -mx-4 flex gap-1 overflow-x-auto px-4 sm:mx-0 sm:px-0"
    >
      {tabs.map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          aria-current={tab.active ? 'page' : undefined}
          className={cn(
            TAB_CLASS,
            tab.active
              ? 'border-876-blue text-876-blue'
              : 'text-muted-foreground hover:text-foreground hover:border-876-surface-border border-transparent'
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  )
}
