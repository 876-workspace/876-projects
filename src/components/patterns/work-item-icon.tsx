import {
  resolveWorkItemIcon,
  type WorkItemIconKey,
} from '@876/projects/work-item-icons'
import { cn } from '@/lib/utils'

// One 16px, current-color outline family for table, board, and detail.
const glyphs: Record<WorkItemIconKey, string> = {
  bug: 'M5 6h6v4a3 3 0 1 1-6 0V6ZM6 6V4a2 2 0 0 1 4 0v2M8 6v7M3 7l2 1m6 0 2-1M3 12l2-1m6 0 2 1',
  feature: 'M8 1.8 14 5v6L8 14.2 2 11V5L8 1.8ZM2 5l6 3.2L14 5M8 8.2v6',
  task: 'M4 2.5h8a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 12V4A1.5 1.5 0 0 1 4 2.5Zm1 5.3 2 2 4-4',
  subtask: 'M2.5 3v6a2.5 2.5 0 0 0 2.5 2.5h2.5M8 8.5h5.5v5H8z',
  custom: 'M8 2.5 13.5 8 8 13.5 2.5 8 8 2.5Z',
  cleanup: 'm10 3 3-2m-8 8 5-6 3 3-6 5M2 13l3-4 3 3-2 2H3l-1-1Z',
  refactor: 'M3 6a5 5 0 0 1 8.2-2.2L13 6M13 3v3h-3m3 4a5 5 0 0 1-8.2 2.2L3 10m0 3v-3h3',
  documentation: 'M8 4C6 2 4 2 2 3v9c2-1 4-1 6 1 2-2 4-2 6-1V3c-2-1-4-1-6 1v9',
  testing: 'M6 2h4M7 2v4l-4 6a1 1 0 0 0 1 1.5h8a1 1 0 0 0 1-1.5L9 6V2m-4 8h6',
  performance: 'M3 12a6 6 0 1 1 10 0M8 9l3-3M5 12h6',
  security: 'M8 2 13 4v4c0 2.5-2 4.7-5 6-3-1.3-5-3.5-5-6V4l5-2Zm-2 6 1.5 1.5L10 7',
  infrastructure: 'M2.5 3h11v4h-11zM2.5 9h11v4h-11zM5 5h.1M5 11h.1',
  migration: 'M2 5h11m-3-3 3 3-3 3m4 3H3m3-3-3 3 3 3',
  design: 'M8 2 2.5 11h11L8 2ZM2 13.5h12M7 8h2',
  investigation: 'M11 6.5a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0ZM10 10l4 4',
}

export function WorkItemIcon({
  typeKey,
  typeName,
  workKind,
  className,
  decorative = false,
}: {
  typeKey?: string | null
  typeName?: string | null
  workKind?: string | null
  className?: string
  decorative?: boolean
}) {
  const icon = resolveWorkItemIcon({ typeKey, typeName, workKind })
  if (!icon) return null
  return (
    <svg
      viewBox="0 0 16 16"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      focusable="false"
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : icon.label}
      aria-hidden={decorative || undefined}
      data-work-item-icon={icon.key}
      className={cn('text-fg-muted mr-1 inline-block size-4 shrink-0 align-text-bottom', className)}
    >
      {decorative ? null : <title>{icon.label}</title>}
      <path d={glyphs[icon.key]} />
    </svg>
  )
}
