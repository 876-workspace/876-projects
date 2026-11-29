import { barChartSchema } from '@876/projects/exhibits'
import { useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

export default function BarExhibit({ data }: { data: unknown }) {
  const chart = barChartSchema.parse(data)
  const [show, setShow] = useState(false)
  const rows = chart.categories.map((category, index) => ({
    category,
    ...Object.fromEntries(
      chart.series.map((series, i) => [`s${i}`, series.values[index]])
    ),
  }))
  return (
    <div>
      <p className="ex-sr-only">
        Bar chart comparing {chart.series.map((s) => s.name).join(', ')} across{' '}
        {chart.categories.length} categories.
      </p>
      <div className="exhibit-chart" aria-hidden="true" inert>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            accessibilityLayer={false}
            data={rows}
            layout={
              chart.orientation === 'horizontal' ? 'vertical' : 'horizontal'
            }
          >
            <CartesianGrid
              stroke="var(--projects-border)"
              strokeOpacity={0.45}
              strokeDasharray="3 3"
            />
            <XAxis
              stroke="var(--projects-fg-muted)"
              dataKey={
                chart.orientation === 'horizontal' ? undefined : 'category'
              }
              type={chart.orientation === 'horizontal' ? 'number' : 'category'}
            />
            <YAxis
              stroke="var(--projects-fg-muted)"
              dataKey={
                chart.orientation === 'horizontal' ? 'category' : undefined
              }
              type={chart.orientation === 'horizontal' ? 'category' : 'number'}
            />
            <Tooltip />
            <Legend />
            {chart.series.map((series, i) => (
              <Bar
                key={series.id}
                dataKey={`s${i}`}
                name={series.name}
                fill={`var(--projects-exhibit-${i + 1})`}
                stackId={chart.stacked ? 'stack' : undefined}
                isAnimationActive={false}
              />
            ))}
          </BarChart>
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
              <th scope="col">Category</th>
              {chart.series.map((s) => (
                <th scope="col" key={s.id}>
                  {s.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {chart.categories.map((category, i) => (
              <tr key={i}>
                <th scope="row">{category}</th>
                {chart.series.map((s) => (
                  <td key={s.id}>{s.values[i]}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
