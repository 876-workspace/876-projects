import { metricRowSchema } from '@876/projects/exhibits'

export default function MetricExhibit({ data }: { data: unknown }) {
  const { metrics } = metricRowSchema.parse(data)
  return (
    <div className="exhibit-metrics">
      {metrics.map((m, i) => (
        <div className="exhibit-metric" key={i}>
          <p className="exhibit-metric-value">
            {m.value}
            {m.unit ? (
              <span className="exhibit-metric-unit"> {m.unit}</span>
            ) : null}
            {m.delta !== undefined ? (
              <span className="exhibit-metric-delta">
                {' '}
                {m.delta >= 0 ? '+' : ''}
                {m.delta}
              </span>
            ) : null}
          </p>
          <p className="exhibit-metric-label">{m.label}</p>
        </div>
      ))}
    </div>
  )
}
