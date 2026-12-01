import type { MetricsSummary } from '@/features/platform/types'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'

export const METRICS_WINDOW_LABELS: Record<'24h' | '7d', string> = {
  '24h': 'Last 24 hours',
  '7d': 'Last 7 days',
}

/**
 * Formats a failure rate with one decimal using integer maths only.
 * `total === 0` renders as an em dash.
 */
export function formatFailureRate(total: number, failed: number): string {
  const safeTotal = Math.trunc(total)
  const safeFailed = Math.trunc(failed)
  if (safeTotal <= 0) return '—'
  const tenths = Math.round((safeFailed * 1000) / safeTotal)
  const whole = Math.floor(tenths / 10)
  const decimal = tenths % 10
  return `${whole}.${decimal}%`
}

const SECTIONS = [
  { key: 'automationRuns', label: 'Automation runs' },
  { key: 'webhookDeliveries', label: 'Webhook deliveries' },
  { key: 'importJobs', label: 'Import jobs' },
] as const

/** Projects-owned platform metrics summary. */
export function ProjectsMetricsSummaryPanel({
  summary,
}: {
  summary: MetricsSummary
}) {
  if (summary.windows.length === 0) {
    return (
      <Card>
        <CardContent>
          <p className="text-fg-muted text-small py-12 text-center">
            No metrics yet
          </p>
        </CardContent>
      </Card>
    )
  }

  return (
    <div
      data-slot="metrics-summary-panel"
      className="grid gap-6 lg:grid-cols-2"
    >
      {summary.windows.map((entry) => (
        <Card key={entry.window}>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              {METRICS_WINDOW_LABELS[entry.window]}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="divide-line divide-y">
              {SECTIONS.map((section) => {
                const counts = entry[section.key]
                return (
                  <div
                    key={section.key}
                    className="text-small flex items-baseline justify-between gap-3 py-2"
                  >
                    <dt className="text-fg font-medium">{section.label}</dt>
                    <dd className="text-fg-muted tabular-nums">
                      {counts.total} total · {counts.failed} failed ·{' '}
                      <span
                        data-slot={`failure-rate-${entry.window}-${section.key}`}
                        className={
                          counts.failed > 0 ? 'text-bad font-medium' : undefined
                        }
                      >
                        {formatFailureRate(counts.total, counts.failed)}
                      </span>
                    </dd>
                  </div>
                )
              })}
            </dl>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}
