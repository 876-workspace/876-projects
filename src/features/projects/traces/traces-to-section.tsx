import Link from 'next/link'

export type TraceLinkItem = {
  id: string
  kind:
    | 'context'
    | 'plan'
    | 'issue'
    | 'run'
    | 'verification'
    | 'report'
    | 'doc'
    | 'pull-request'
  label: string
  meta?: string | null
  href?: string | null
  external?: boolean
}

const KIND_LABELS: Record<TraceLinkItem['kind'], string> = {
  context: 'Context',
  plan: 'Plan',
  issue: 'Issue',
  run: 'Run',
  verification: 'Verification',
  report: 'Report',
  doc: 'Doc',
  'pull-request': 'PR',
}

export function TracesToSection({
  items,
  title = 'Traces to',
  compact = false,
}: {
  items: readonly TraceLinkItem[]
  title?: string
  compact?: boolean
}) {
  if (items.length === 0) return null

  return (
    <section
      aria-label={title}
      data-slot="traces-to"
      className={
        compact
          ? 'border-line flex flex-wrap items-center gap-1.5 border-t pt-2 text-xs'
          : 'border-line bg-surface rounded-md border p-3 text-xs'
      }
    >
      <span className="text-fg-muted font-semibold tracking-wide uppercase text-[11px] mr-1">
        {title}:
      </span>
      <div className="flex flex-wrap items-center gap-1.5">
        {items.map((item, idx) => (
          <span
            key={`${item.kind}:${item.id}:${idx}`}
            className="inline-flex items-center gap-1.5"
          >
            {idx > 0 && compact ? (
              <span aria-hidden="true" className="text-fg-subtle">
                →
              </span>
            ) : null}
            <span className="border-line bg-surface-2 text-fg inline-flex items-center gap-1 rounded-xs border px-1.5 py-0.5">
              <span className="text-fg-muted font-medium uppercase text-[10px]">
                {KIND_LABELS[item.kind]}
              </span>
              {item.href ? (
                item.external ? (
                  <a
                    href={item.href}
                    target="_blank"
                    rel="noreferrer"
                    className="focus-visible:outline-info text-info font-medium hover:underline focus-visible:outline-2"
                  >
                    {item.label}
                  </a>
                ) : (
                  <Link
                    href={item.href}
                    className="focus-visible:outline-info text-info font-medium hover:underline focus-visible:outline-2"
                  >
                    {item.label}
                  </Link>
                )
              ) : (
                <span className="font-medium text-fg">{item.label}</span>
              )}
              {item.meta ? (
                <span className="text-fg-subtle">({item.meta})</span>
              ) : null}
            </span>
          </span>
        ))}
      </div>
    </section>
  )
}
