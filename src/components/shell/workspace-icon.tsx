import type { WorkspaceIcon as Choice } from '@876/projects/contracts'
import { LayoutGrid, Sparkles, Star } from '@/components/ui/icons'

const icons = { grid: LayoutGrid, star: Star, sparkles: Sparkles }
export function WorkspaceIcon({
  icon,
  name,
  className,
}: {
  icon: Choice
  name: string
  className?: string
}) {
  if (icon === 'initials') {
    const initials = name
      .trim()
      .split(/\s+/u)
      .slice(0, 2)
      .map((word) => Array.from(word)[0] ?? '')
      .join('')
      .toUpperCase()
    return (
      <span aria-hidden="true" className={className}>
        {initials || 'P'}
      </span>
    )
  }
  const Icon = icons[icon]
  return <Icon aria-hidden="true" className={className} />
}
