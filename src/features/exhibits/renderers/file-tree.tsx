import { fileTreeSchema } from '@876/projects/exhibits'
import type { z } from 'zod'

type Entry = z.infer<typeof fileTreeSchema>['entries'][number]
type TreeNode = { name: string; entry?: Entry; children: Map<string, TreeNode> }

function TreeList({ nodes }: { nodes: Map<string, TreeNode> }) {
  return (
    <ul>
      {[...nodes.values()].map((node) => (
        <li key={node.name}>
          <code>{node.name}</code>{' '}
          <span>
            {node.entry?.kind ?? 'directory'}
            {node.entry?.change ? ` · ${node.entry.change}` : ''}
          </span>
          {node.entry?.note && <span> — {node.entry.note}</span>}
          {node.children.size > 0 && <TreeList nodes={node.children} />}
        </li>
      ))}
    </ul>
  )
}

export default function FileTreeExhibit({ data }: { data: unknown }) {
  const tree = fileTreeSchema.parse(data)
  const nodes = new Map<string, TreeNode>()
  for (const entry of tree.entries) {
    let children = nodes
    const parts = entry.path.split('/')
    for (const [index, part] of parts.entries()) {
      let node = children.get(part)
      if (!node) {
        node = { name: part, children: new Map() }
        children.set(part, node)
      }
      children = node.children
      if (index === parts.length - 1) node.entry = entry
    }
  }
  return (
    <div className="exhibit-tree">
      {tree.root && <strong>{tree.root}</strong>}
      <TreeList nodes={nodes} />
    </div>
  )
}
