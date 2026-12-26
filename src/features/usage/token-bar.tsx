import { SrTable } from '@/components/ui/dashboard/charts/sr-table'

import { formatCompactNumber } from './usage-amounts'
import { tokenSegments, type TokenSegment } from './work-usage-model'

const share = (segment: TokenSegment, total: number) =>
  `${Math.round((segment.tokens / total) * 100)}%`

/** The tokens of some work as one bar with a legend, and as a table for screen readers. */
export function TokenBar({
  tokens,
  caption,
}: {
  tokens: Parameters<typeof tokenSegments>[0]
  caption: string
}) {
  const segments = tokenSegments(tokens)
  const total = segments.reduce((sum, segment) => sum + segment.tokens, 0)
  if (total === 0) return null
  return (
    <div className="flex flex-col gap-2">
      <div
        aria-hidden="true"
        className="bg-track rounded-pill flex h-2.5 gap-0.5 overflow-hidden"
      >
        {segments.map((segment) => (
          <div
            key={segment.key}
            data-segment={segment.key}
            data-tone={segment.tone}
            className="rounded-pill min-w-0.5 bg-(--tone)"
            style={{ flex: `${segment.tokens / total} 1 0` }}
          />
        ))}
      </div>
      <div
        aria-hidden="true"
        className="text-caption text-fg-muted flex flex-wrap gap-x-4 gap-y-1 tabular-nums"
      >
        {segments.map((segment) => (
          <span key={segment.key} className="inline-flex items-center gap-1.5">
            <span
              data-tone={segment.tone}
              className="size-2 shrink-0 rounded-full bg-(--tone)"
            />
            <span>
              {segment.label}{' '}
              <span className="text-fg font-medium">
                {formatCompactNumber(segment.tokens)}
              </span>
            </span>
          </span>
        ))}
      </div>
      <SrTable
        caption={caption}
        columns={['Category', 'Tokens', 'Share']}
        rows={segments.map((segment) => [
          segment.label,
          String(segment.tokens),
          share(segment, total),
        ])}
      />
    </div>
  )
}
