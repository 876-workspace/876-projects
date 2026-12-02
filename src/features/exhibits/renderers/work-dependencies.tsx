'use client'

import { workDependenciesSchema } from '@876/projects/exhibits'
import { useEffect, useMemo, useState } from 'react'
import { FlowDiagram } from '../flow/flow-diagram.js'
import { createReferenceResolver } from '@/lib/client/references'
import type { ResolvedReference } from '@/features/richdoc/references'

type NodeState =
  | { state: 'loading' }
  | { state: 'unavailable' }
  | { state: 'resolved'; resolved: ResolvedReference }

export default function WorkDependenciesExhibit({ data }: { data: unknown }) {
  const parsed = useMemo(() => workDependenciesSchema.parse(data), [data])
  const items = 'issues' in parsed ? parsed.issues : parsed.nodes
  const edges = parsed.edges
  const resolve = useMemo(() => createReferenceResolver(), [])

  const [records, setRecords] = useState<Record<string, NodeState>>(() =>
    Object.fromEntries(items.map((i) => [i.id, { state: 'loading' }]))
  )

  useEffect(() => {
    let cancelled = false

    items.forEach((item) => {
      resolve('issue', item.id)
        .then((res) => {
          if (cancelled) return
          if (res) {
            setRecords((prev) => ({
              ...prev,
              [item.id]: { state: 'resolved', resolved: res },
            }))
          } else {
            setRecords((prev) => ({
              ...prev,
              [item.id]: { state: 'unavailable' },
            }))
          }
        })
        .catch(() => {
          if (!cancelled) {
            setRecords((prev) => ({
              ...prev,
              [item.id]: { state: 'unavailable' },
            }))
          }
        })
    })

    return () => {
      cancelled = true
    }
  }, [items, resolve])

  const nodes = items.map((item) => {
    const rec = records[item.id] ?? { state: 'loading' }
    let kind = 'Loading'
    if (rec.state === 'unavailable') {
      kind = 'Unavailable'
    } else if (rec.state === 'resolved') {
      kind = rec.resolved.status ?? 'resolved'
    }

    return {
      key: item.id,
      label: item.label,
      kind,
    }
  })

  return (
    <div className="ex-work-dependencies w-full">
      <FlowDiagram
        title="Work dependencies diagram"
        nodes={nodes}
        edges={edges}
      />
      <div className="border-line mt-3 border-t pt-2">
        <p className="text-fg-muted text-caption mb-1.5 font-medium tracking-wider uppercase">
          Referenced Issues
        </p>
        <ul className="text-caption m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0">
          {items.map((item) => {
            const rec = records[item.id]
            const url =
              rec?.state === 'resolved' && rec.resolved.url
                ? rec.resolved.url
                : `/issues/${encodeURIComponent(item.id)}`
            const statusLabel =
              rec?.state === 'resolved'
                ? rec.resolved.status
                : rec?.state === 'unavailable'
                  ? 'Unavailable'
                  : 'Loading'

            return (
              <li
                key={item.id}
                data-testid={`dependency-node-${item.id}`}
                data-state={rec?.state ?? 'loading'}
              >
                <a
                  href={url}
                  className="text-fg focus-visible:outline-info font-medium hover:underline focus-visible:outline-2"
                >
                  {item.label}
                </a>
                <span className="text-fg-muted text-caption ml-1">
                  ({statusLabel})
                </span>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}
