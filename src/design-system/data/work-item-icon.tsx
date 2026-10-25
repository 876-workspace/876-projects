import { resolveWorkItemIcon } from '@876/projects/work-item-icons'
import { cn } from '../../lib/utils.js'

/**
 * Semantic work-item icon: type-owned glyphs for Bug/Feature/Goal, the
 * work-kind glyph for classified tasks, and nothing when the item carries
 * no meaningful classification. Presentation resolves here so a future
 * SVG-backed renderer replaces this one component only.
 */
export function WorkItemIcon({
  typeKey,
  workKind,
  className,
}: {
  typeKey?: string | null
  workKind?: string | null
  className?: string
}) {
  const icon = resolveWorkItemIcon({ typeKey, workKind })
  if (!icon) return null
  return (
    <span
      role="img"
      aria-label={icon.label}
      title={icon.label}
      className={cn('mr-1 shrink-0', className)}
    >
      {icon.emoji}
    </span>
  )
}
