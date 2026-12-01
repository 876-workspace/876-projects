import type { BriefSize } from '@876/projects/preferences'

export type BriefSizeBadgeProps = {
  size?:
    BriefSize | 'S' | 'M' | 'L' | 'small' | 'medium' | 'large' | string | null
}

const SIZE_CONFIG: Record<
  string,
  {
    label: 'Small brief' | 'Medium brief' | 'Large brief'
    text: 'S' | 'M' | 'L'
  }
> = {
  s: { label: 'Small brief', text: 'S' },
  small: { label: 'Small brief', text: 'S' },
  m: { label: 'Medium brief', text: 'M' },
  medium: { label: 'Medium brief', text: 'M' },
  l: { label: 'Large brief', text: 'L' },
  large: { label: 'Large brief', text: 'L' },
}

export function BriefSizeBadge({ size }: BriefSizeBadgeProps) {
  if (!size) return null
  const config = SIZE_CONFIG[size.toLowerCase()]
  if (!config) return null

  return (
    <span
      className="border-line text-fg-muted text-caption inline-flex items-center justify-center rounded-sm border px-1.5 py-0 font-mono font-semibold uppercase"
      title={config.label}
      aria-label={config.label}
    >
      {config.text}
    </span>
  )
}
