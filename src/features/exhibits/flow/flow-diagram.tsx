'use client'

import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react'

import {
  chooseLayout,
  edgePath,
  type FlowEdgeInput,
  type FlowNodeInput,
  type PositionedNode,
} from './layout.js'

const KIND_COLOR: Record<string, string> = {
  service: 'var(--projects-exhibit-1)',
  store: 'var(--projects-exhibit-4)',
  actor: 'var(--projects-exhibit-3)',
  external: 'var(--projects-exhibit-6)',
}

function useContainerWidth(ref: React.RefObject<HTMLElement | null>) {
  const [width, setWidth] = useState<number | null>(null)
  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    setWidth(element.clientWidth || null)
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => {
      const next = Math.round(entry?.contentRect.width ?? 0)
      // Ignore sub-pixel noise and collapsed (display: none) states.
      if (next > 0) setWidth((current) => (current === next ? current : next))
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref])
  return width
}

function NodeShape({
  node,
  active,
}: {
  node: PositionedNode
  active: boolean
}) {
  const color =
    (node.kind && KIND_COLOR[node.kind]) || 'var(--projects-fg-subtle)'
  const { width: w, height: h } = node
  const x = -w / 2
  const y = -h / 2
  const common = {
    className: 'fl-shape',
    stroke: color,
    strokeWidth: active ? 2 : 1.25,
    style: {
      fill: `color-mix(in oklab, ${color} 8%, var(--projects-surface))`,
    },
  }
  if (node.kind === 'store') {
    const ry = 6
    return (
      <>
        <path
          {...common}
          d={`M${x},${y + ry} a${w / 2},${ry} 0 0 1 ${w},0 v${h - 2 * ry} a${w / 2},${ry} 0 0 1 ${-w},0 z`}
        />
        <path
          className="fl-shape"
          fill="none"
          stroke={color}
          strokeWidth={1.25}
          d={`M${x},${y + ry} a${w / 2},${ry} 0 0 0 ${w},0`}
        />
      </>
    )
  }
  return (
    <rect
      {...common}
      x={x}
      y={y}
      width={w}
      height={h}
      rx={node.kind === 'actor' ? h / 2 : 8}
      strokeDasharray={node.kind === 'external' ? '5 4' : undefined}
    />
  )
}

/**
 * Hand-written SVG graph. Layout is dagre; nodes are focusable and highlight
 * their connections. A visually hidden list carries the same data for
 * screen readers.
 */
export function FlowDiagram({
  title,
  nodes,
  edges,
  selectable = false,
  initial,
}: {
  title: string
  nodes: FlowNodeInput[]
  edges: FlowEdgeInput[]
  selectable?: boolean
  initial?: string
}) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const containerWidth = useContainerWidth(wrapRef)
  const flow = useMemo(
    () => chooseLayout(nodes, edges, containerWidth),
    [nodes, edges, containerWidth]
  )
  const [focusKey, setActiveKey] = useState<string | null>(null)
  const [selectedKey, setSelectedKey] = useState<string | null>(initial ?? null)
  // A key that no longer exists (data changed while focused) counts as none.
  const currentKey = selectable ? selectedKey : focusKey
  const activeKey = nodes.some((node) => node.key === currentKey)
    ? currentKey
    : null
  const markerId = useId().replace(/:/g, '')

  const labels = new Map(nodes.map((node) => [node.key, node.label]))
  const connected = (from: string, to: string) =>
    activeKey === null ||
    from === activeKey ||
    (!selectable && to === activeKey)

  return (
    <div className="fl-wrap" ref={wrapRef}>
      <div className="fl-scroll" tabIndex={-1}>
        <svg
          className="fl-svg"
          role="group"
          aria-label={title}
          width={flow.width}
          height={flow.height}
          viewBox={`0 0 ${flow.width} ${flow.height}`}
          data-direction={flow.direction}
        >
          <defs>
            <marker
              id={markerId}
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M0,1 L9,5 L0,9 z" className="fl-arrow" />
            </marker>
          </defs>
          <g aria-hidden="true">
            {flow.edges.map((edge) => (
              <g
                key={edge.id}
                className="fl-edge"
                data-dim={!connected(edge.from, edge.to)}
              >
                <path
                  d={edgePath(edge.points)}
                  fill="none"
                  markerEnd={`url(#${markerId})`}
                />
                {edge.label && edge.labelBox ? (
                  <g
                    transform={`translate(${edge.labelBox.x} ${edge.labelBox.y})`}
                  >
                    <rect
                      className="fl-label-bg"
                      x={-edge.labelBox.width / 2}
                      y={-edge.labelBox.height / 2}
                      width={edge.labelBox.width}
                      height={edge.labelBox.height}
                      rx={4}
                    />
                    <text className="fl-label" textAnchor="middle" dy="0.34em">
                      {edge.label}
                    </text>
                  </g>
                ) : null}
              </g>
            ))}
          </g>
          {flow.nodes.map((node) => {
            const out = edges.filter((edge) => edge.from === node.key)
            const into = edges.filter((edge) => edge.to === node.key)
            const describe = (list: FlowEdgeInput[], side: 'to' | 'from') =>
              list
                .map(
                  (edge) =>
                    `${labels.get(edge[side])}${edge.label ? ` (${edge.label})` : ''}`
                )
                .join(', ')
            const aria = [
              node.label,
              node.kind,
              out.length ? `sends to ${describe(out, 'to')}` : '',
              into.length ? `receives from ${describe(into, 'from')}` : '',
            ]
              .filter(Boolean)
              .join('. ')
            const on = activeKey === node.key
            const dim =
              activeKey !== null &&
              !on &&
              !edges.some(
                (edge) =>
                  (edge.from === activeKey && edge.to === node.key) ||
                  (!selectable &&
                    edge.to === activeKey &&
                    edge.from === node.key)
              )
            return (
              <g
                key={node.key}
                className="fl-node"
                data-kind={node.kind ?? 'none'}
                data-dim={dim}
                transform={`translate(${node.x} ${node.y})`}
                tabIndex={0}
                role={selectable ? 'button' : 'img'}
                aria-label={aria}
                aria-pressed={selectable ? on : undefined}
                onClick={
                  selectable ? () => setSelectedKey(node.key) : undefined
                }
                onKeyDown={
                  selectable
                    ? (event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          setSelectedKey(node.key)
                        }
                      }
                    : undefined
                }
                onFocus={() => {
                  if (!selectable) setActiveKey(node.key)
                }}
                onBlur={() => {
                  if (!selectable) setActiveKey(null)
                }}
                onMouseEnter={() => {
                  if (!selectable) setActiveKey(node.key)
                }}
                onMouseLeave={() => {
                  if (!selectable) setActiveKey(null)
                }}
              >
                <NodeShape node={node} active={on} />
                {node.kind ? (
                  <text
                    className="fl-kind"
                    textAnchor="middle"
                    y={-node.height / 2 + (node.kind === 'store' ? 25 : 15)}
                  >
                    {node.kind}
                  </text>
                ) : null}
                <text className="fl-text" textAnchor="middle">
                  {node.lines.map((line, index) => (
                    <tspan
                      key={index}
                      x={0}
                      y={
                        (node.kind ? (node.kind === 'store' ? 12 : 7) : 0) -
                        ((node.lines.length - 1) * 16) / 2 +
                        index * 16 +
                        4
                      }
                    >
                      {line}
                    </tspan>
                  ))}
                </text>
              </g>
            )
          })}
        </svg>
      </div>
      <ul className="ex-sr-only">
        {nodes.map((node) => (
          <li key={node.key}>
            {node.label}
            {node.kind ? `, ${node.kind}` : ''}
          </li>
        ))}
        {edges.map((edge, index) => (
          <li key={`f${index}`}>
            {labels.get(edge.from)} to {labels.get(edge.to)}
            {edge.label ? `: ${edge.label}` : ''}
          </li>
        ))}
      </ul>
    </div>
  )
}
