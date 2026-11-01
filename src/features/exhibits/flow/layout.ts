import { graphlib, layout } from '@dagrejs/dagre'

export type FlowDirection = 'LR' | 'TB'

export interface FlowNodeInput {
  key: string
  label: string
  kind?: string
}

export interface FlowEdgeInput {
  from: string
  to: string
  label?: string
}

export interface PositionedNode extends FlowNodeInput {
  x: number
  y: number
  width: number
  height: number
  lines: string[]
}

export interface PositionedEdge extends FlowEdgeInput {
  id: string
  points: { x: number; y: number }[]
  labelBox?: { x: number; y: number; width: number; height: number }
}

export interface FlowLayout {
  direction: FlowDirection
  width: number
  height: number
  nodes: PositionedNode[]
  edges: PositionedEdge[]
}

const CHAR_WIDTH = 6.6
const LINE_HEIGHT = 16
const KIND_ROW = 14
const MAX_CHARS = 22
const MARGIN = 16

export function wrapLabel(text: string, max = MAX_CHARS): string[] {
  const lines: string[] = []
  let current = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    // Long unbroken tokens (keys, paths) are split so a node never grows unbounded.
    const pieces = word.match(new RegExp(`.{1,${max}}`, 'g')) ?? [word]
    for (const piece of pieces) {
      if (current && (current + ' ' + piece).length > max) {
        lines.push(current)
        current = piece
      } else {
        current = current ? current + ' ' + piece : piece
      }
    }
  }
  if (current) lines.push(current)
  return lines.slice(0, 4).length < lines.length
    ? [...lines.slice(0, 3), (lines[3] ?? '').slice(0, max - 1) + '…']
    : lines
}

export function textWidth(text: string): number {
  return Math.ceil(text.length * CHAR_WIDTH)
}

/** Deterministic dagre layout. Pure: sizes come from label length, not the DOM. */
export function layoutFlow(
  nodes: FlowNodeInput[],
  edges: FlowEdgeInput[],
  direction: FlowDirection
): FlowLayout {
  const graph = new graphlib.Graph({ multigraph: true })
  graph.setGraph({
    rankdir: direction,
    nodesep: direction === 'LR' ? 28 : 36,
    ranksep: direction === 'LR' ? 72 : 56,
    edgesep: 14,
    marginx: MARGIN,
    marginy: MARGIN,
  })
  graph.setDefaultEdgeLabel(() => ({}))

  const sizes = new Map<
    string,
    { width: number; height: number; lines: string[] }
  >()
  for (const node of nodes) {
    const lines = wrapLabel(node.label)
    const kindWidth = node.kind ? textWidth(node.kind) * 0.85 : 0
    const width = Math.max(
      112,
      Math.max(...lines.map(textWidth), kindWidth) + 32
    )
    const height =
      20 +
      lines.length * LINE_HEIGHT +
      (node.kind ? KIND_ROW : 0) +
      // Cylinder caps take vertical room.
      (node.kind === 'store' ? 10 : 0)
    sizes.set(node.key, { width, height, lines })
    graph.setNode(node.key, { width, height })
  }
  const edgeIds: string[] = []
  edges.forEach((edge, index) => {
    const id = `e${index}`
    edgeIds.push(id)
    graph.setEdge(
      edge.from,
      edge.to,
      edge.label
        ? { width: textWidth(edge.label) + 12, height: 18, labelpos: 'c' }
        : {},
      id
    )
  })
  layout(graph)

  const info = graph.graph() as { width?: number; height?: number }
  const positionedNodes = nodes.map((node): PositionedNode => {
    const placed = graph.node(node.key) as { x: number; y: number }
    const size = sizes.get(node.key)!
    return { ...node, ...size, x: placed.x, y: placed.y }
  })
  const positionedEdges = edges.map((edge, index): PositionedEdge => {
    const id = edgeIds[index]!
    const placed = graph.edge(edge.from, edge.to, id) as {
      points: { x: number; y: number }[]
      x?: number
      y?: number
      width?: number
      height?: number
    }
    return {
      ...edge,
      id,
      points: placed.points,
      labelBox:
        edge.label && placed.x !== undefined && placed.y !== undefined
          ? {
              x: placed.x,
              y: placed.y,
              width: placed.width ?? 0,
              height: placed.height ?? 18,
            }
          : undefined,
    }
  })
  return {
    direction,
    width: Math.ceil(info.width ?? 0),
    height: Math.ceil(info.height ?? 0),
    nodes: positionedNodes,
    edges: positionedEdges,
  }
}

/** Pick the orientation that fits the container, then the shorter one. */
export function chooseLayout(
  nodes: FlowNodeInput[],
  edges: FlowEdgeInput[],
  containerWidth: number | null
): FlowLayout {
  const lr = layoutFlow(nodes, edges, 'LR')
  if (containerWidth === null) return lr
  const tb = layoutFlow(nodes, edges, 'TB')
  const fits = [lr, tb].filter((l) => l.width <= containerWidth)
  if (fits.length > 0) return fits.sort((a, b) => a.height - b.height)[0]!
  return lr.width <= tb.width ? lr : tb
}

/** Path with rounded corners through dagre's route points. */
export function edgePath(points: { x: number; y: number }[]): string {
  if (points.length < 2) return ''
  const [first, ...rest] = points
  let d = `M${first!.x},${first!.y}`
  for (let i = 0; i < rest.length - 1; i += 1) {
    const p = rest[i]!
    const next = rest[i + 1]!
    d += ` Q${p.x},${p.y} ${(p.x + next.x) / 2},${(p.y + next.y) / 2}`
  }
  const last = rest[rest.length - 1]!
  return d + ` L${last.x},${last.y}`
}
