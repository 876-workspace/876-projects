import { metricRowSchema } from '@876/projects/exhibits'

export default function MetricExhibit({ data }: { data: unknown }) {
  const { metrics } = metricRowSchema.parse(data)
  return (
    <ul className="exhibit-metrics">
      {metrics.map((m, i) => (
        <li key={i}>
          <strong>{m.label}</strong>: {m.value}
          {m.unit ? ` ${m.unit}` : ''}
          {m.delta !== undefined
            ? ` (${m.delta >= 0 ? '+' : ''}${m.delta})`
            : ''}
        </li>
      ))}
    </ul>
  )
}
