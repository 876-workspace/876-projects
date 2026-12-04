import type { MetricResultOk } from '@876/projects/metrics'
import {
  formatMetricValue,
  shareBasisPoints,
} from '@/components/ui/dashboard/charts/model'
import { chartTone, type ToneName } from '@/design-system/primitives/tone'

export type InsightSegment = {
  key: string
  label: string
  value: number
  tone?: ToneName
  onSelect?: () => void
}
export type InsightBreakdownProps =
  | { segments: InsightSegment[]; result?: never }
  | { result: MetricResultOk; segments?: never }

export function InsightBreakdown(props: InsightBreakdownProps) {
  const result = props.result
  const segments =
    props.segments?.map((s) => ({ ...s, value: String(s.value) })) ??
    (result?.groups[0]?.breakdown ?? []).map((s, i) => ({
      ...s,
      tone: chartTone(i),
    }))
  const positive = segments.filter((s) =>
    result ? BigInt(s.value) > 0n : Number(s.value) > 0
  )
  const zeroCount = segments.length - positive.length
  const total = result
    ? positive.reduce((sum, s) => sum + BigInt(s.value), 0n).toString()
    : String(positive.reduce((sum, s) => sum + Number(s.value), 0))
  const share = (value: string) =>
    result
      ? shareBasisPoints(value, total) / 100
      : (Number(value) / Number(total)) * 100
  return (
    <div data-console-ds data-slot="insight-breakdown" className="space-y-2">
      <div className="ds-meter flex w-full overflow-hidden" aria-hidden="true">
        {positive.map((s, i) => (
          <span
            key={s.key}
            data-tone={s.tone ?? chartTone(i)}
            className="h-full bg-(--tone)"
            style={{ width: `${share(s.value)}%` }}
          />
        ))}
      </div>
      <ul className="text-small space-y-1">
        {positive.map((s, i) => (
          <li key={s.key} className="flex justify-between gap-2">
            <span data-tone={s.tone ?? chartTone(i)} className="min-w-0">
              <span
                aria-hidden="true"
                className="mr-2 inline-block size-2 rounded-full bg-(--tone)"
              />
              {'onSelect' in s && s.onSelect ? (
                <button
                  type="button"
                  className="underline"
                  onClick={s.onSelect}
                >
                  {s.label}
                </button>
              ) : (
                s.label
              )}
            </span>
            <span className="shrink-0 tabular-nums">
              {result
                ? formatMetricValue(
                    s.value,
                    result.unit,
                    result.groups[0]?.currency ?? null
                  )
                : Number(s.value).toLocaleString()}{' '}
              · {Math.round(share(s.value))}%
            </span>
          </li>
        ))}
      </ul>
      {zeroCount > 0 && (
        <p className="text-caption text-fg-muted">+{zeroCount} with none</p>
      )}
    </div>
  )
}
