import { flowDiagramSchema } from '@876/projects/exhibits'
import { FlowDiagram } from '../flow/flow-diagram.js'

export default function FlowExhibit({ data }: { data: unknown }) {
  const flow = flowDiagramSchema.parse(data)
  return (
    <FlowDiagram
      title="Flow diagram"
      nodes={flow.nodes.map(({ id, ...node }) => ({ key: id, ...node }))}
      edges={flow.edges}
    />
  )
}
