import dynamic from 'next/dynamic'
import { lazy } from 'react'
import type { RichDocBlock } from '@876/projects/richdoc'

// Recharts measures the browser, so charts render nothing on the server. Load
// them client-side only to keep Recharts out of the server bundle.
const chartView = (
  load: () => Promise<{ default: React.ComponentType<{ data: unknown }> }>
) => dynamic(load, { ssr: false, loading: () => null })

const views: Record<string, React.ComponentType<{ data: unknown }>> = {
  'chart.bar': chartView(() => import('./bar.js')),
  'chart.pie': chartView(() => import('./pie.js')),
  'diagram.flow': lazy(() => import('./flow.js')),
  'code.file-tree': lazy(() => import('./file-tree.js')),
  'chart.line': chartView(() => import('./line.js')),
  'metric.row': lazy(() => import('./metric.js')),
  'diagram.states': lazy(() => import('./states.js')),
  'code.diff': lazy(() => import('./diff.js')),
  'work.issues': lazy(() => import('./work-issues.js')),
  'work.dependencies': lazy(() => import('./work-dependencies.js')),
  'pr.status': lazy(() => import('./pr-status.js')),
  'run.progress': lazy(() => import('./run-progress.js')),
  'model.scenarios': lazy(() => import('./scenarios.js')),
  'explainer.steps': lazy(() => import('./steps.js')),
  'decision.tradeoffs': lazy(() => import('./tradeoffs.js')),
  'diagram.sequence': lazy(() => import('./sequence.js')),
  'data.schema': lazy(() => import('./data-schema.js')),
}

export default function Exhibit({
  data,
}: {
  data: Extract<RichDocBlock, { type: 'exhibit' }>['data']
}) {
  const View = views[data.exhibit]
  if (!View) throw new Error('Exhibit renderer unavailable')
  return (
    <figure
      className={`ex exhibit-frame ${data.width === 'wide' ? 'rd-wide' : ''}`}
    >
      <div
        className="exhibit-scroll"
        role="group"
        aria-label={data.caption ?? 'Exhibit'}
        tabIndex={0}
      >
        <View data={data.data} />
      </div>
      {data.caption && <figcaption>{data.caption}</figcaption>}
      {data.evidence && (
        <p className="exhibit-evidence">
          <strong>
            {data.evidence.kind[0].toUpperCase() + data.evidence.kind.slice(1)}
          </strong>
          {data.evidence.source ? ` · ${data.evidence.source}` : ''}
          {data.evidence.asOf ? ` · ${data.evidence.asOf}` : ''}
        </p>
      )}
    </figure>
  )
}
