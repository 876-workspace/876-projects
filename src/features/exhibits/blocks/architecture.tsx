import type { RichDocArchitectureData } from '@876/projects/richdoc'
import { useMemo } from 'react'

import { FlowDiagram } from '../flow/flow-diagram.js'
import { ExhibitTitle, RichText } from '../rich-text.js'

function plainTitle(data: RichDocArchitectureData): string {
  return (
    (data.title ?? [])
      .map((node) => (node.type === 'mention' ? node.label : node.text))
      .join('') || 'Architecture'
  )
}

export default function ArchitectureBlock({
  data,
}: {
  data: RichDocArchitectureData
}) {
  const edges = useMemo(
    () => data.flows.map(({ from, to, label }) => ({ from, to, label })),
    [data.flows]
  )
  return (
    <div className="ex ex-architecture">
      <ExhibitTitle value={data.title} />
      {data.summary ? (
        <p className="ex-summary">
          <RichText value={data.summary} />
        </p>
      ) : null}
      <FlowDiagram title={plainTitle(data)} nodes={data.nodes} edges={edges} />
    </div>
  )
}
