import { lineChartSchema } from '@876/projects/exhibits'
import { useState } from 'react'
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

export default function LineExhibit({ data }: { data: unknown }) {
  const chart = lineChartSchema.parse(data)
  const [show, setShow] = useState(false)
  return (
    <div>
      <p className="ex-sr-only">
        Line chart with {chart.series.length} series and{' '}
        {chart.series.reduce((n, s) => n + s.points.length, 0)} points.
      </p>
      <div className="exhibit-chart" aria-hidden="true" inert>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart accessibilityLayer={false}>
            <CartesianGrid
              stroke="var(--projects-border)"
              strokeOpacity={0.45}
              strokeDasharray="3 3"
            />
            <XAxis
              dataKey="x"
              type={chart.xAxis.type === 'category' ? 'category' : 'number'}
              allowDuplicatedCategory={false}
              tickFormatter={
                chart.xAxis.type === 'time'
                  ? (value: number) =>
                      new Date(value).toISOString().slice(0, 10)
                  : undefined
              }
              label={
                chart.xAxis.label
                  ? { value: chart.xAxis.label, position: 'insideBottom' }
                  : undefined
              }
            />
            <YAxis
              label={
                chart.yAxis.label
                  ? {
                      value: chart.yAxis.label,
                      angle: -90,
                      position: 'insideLeft',
                    }
                  : undefined
              }
            />
            <Tooltip />
            <Legend />
            {chart.series.map((s, i) => (
              <Line
                key={s.id}
                data={s.points.map((p) => ({
                  ...p,
                  x:
                    chart.xAxis.type === 'time' ? Date.parse(String(p.x)) : p.x,
                }))}
                dataKey="y"
                name={s.name}
                stroke={`var(--projects-exhibit-${i + 1})`}
                dot={false}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <button
        type="button"
        className="exhibit-toggle"
        aria-expanded={show}
        onClick={() => setShow(!show)}
      >
        View data
      </button>
      {show && (
        <table>
          <thead>
            <tr>
              <th>Series</th>
              <th>X</th>
              <th>Y</th>
            </tr>
          </thead>
          <tbody>
            {chart.series.flatMap((s) =>
              s.points.map((p, i) => (
                <tr key={`${s.id}-${i}`}>
                  <td>{s.name}</td>
                  <td>{p.x}</td>
                  <td>{p.y}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      )}
    </div>
  )
}
