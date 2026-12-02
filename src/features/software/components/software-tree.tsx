import Link from 'next/link'
import type {
  SoftwareCatalogTree,
  SoftwareCatalogTreeEntry,
} from '@876/projects/contracts'
import { coverageWords } from '../module-words'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/design-system/data/empty'

type Node = { entry: SoftwareCatalogTreeEntry; children: Node[] }

function buildTree(entries: readonly SoftwareCatalogTreeEntry[]): Node[] {
  const nodes = new Map<string, Node>(
    entries.map((entry) => [entry.entity.id, { entry, children: [] }])
  )
  const roots: Node[] = []
  for (const node of nodes.values()) {
    const parent = node.entry.entity.parentEntityId
      ? nodes.get(node.entry.entity.parentEntityId)
      : undefined
    if (parent) parent.children.push(node)
    else roots.push(node)
  }
  return roots
}

const KIND_LABEL: Record<string, string> = {
  application: 'Application',
  system: 'Application',
  area: 'Area',
  subsystem: 'Area',
}

function kindLabel(kind: string): string {
  return KIND_LABEL[kind] ?? 'Module'
}

function Branch({ node, base }: { node: Node; base: string }) {
  const { entry } = node
  const words = coverageWords(entry.coverage)
  return (
    <li>
      <div className="border-line flex flex-col gap-0.5 border-b py-3">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <Link
            href={`${base}/software/${encodeURIComponent(entry.entity.key)}`}
            className="focus-visible:outline-info rounded-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            {entry.entity.name}
          </Link>
          <span className="text-fg-muted text-caption">
            {kindLabel(entry.entity.kind)}
          </span>
          {entry.missingSource ? (
            <span className="text-warn text-caption">
              Not found in the code any more
            </span>
          ) : null}
        </div>
        <p className="text-fg-muted text-small">{words.join(' · ')}</p>
      </div>
      {node.children.length > 0 ? (
        <ul className="border-line ml-4 border-l pl-3">
          {node.children.map((child) => (
            <Branch key={child.entry.entity.id} node={child} base={base} />
          ))}
        </ul>
      ) : null}
    </li>
  )
}

/** The project's applications, areas and modules, with counts in words. */
export function SoftwareTree({
  catalog,
  projectId,
}: {
  catalog: SoftwareCatalogTree
  projectId: string
}) {
  const entries = catalog.entities.filter(
    (entry) =>
      entry.entity.kind !== 'setting' && entry.entity.kind !== 'lifecycle'
  )
  if (entries.length === 0)
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>No software described yet</EmptyTitle>
          <EmptyDescription>
            Modules appear here after the first sync from the code.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  const base = `/projects/${encodeURIComponent(projectId)}`
  return (
    <nav aria-label="Software">
      <ul>
        {buildTree(entries).map((node) => (
          <Branch key={node.entry.entity.id} node={node} base={base} />
        ))}
      </ul>
      {catalog.truncated ? (
        <p className="text-fg-muted text-small mt-3">
          Only the first {catalog.entities.length} are shown.
        </p>
      ) : null}
    </nav>
  )
}
