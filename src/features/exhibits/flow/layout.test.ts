import { describe, expect, it } from 'vitest'

import { chooseLayout, edgePath, layoutFlow, wrapLabel } from './layout.js'

const nodes = [
  { key: 'a', label: 'Alpha service', kind: 'service' },
  { key: 'b', label: 'Beta', kind: 'store' },
  {
    key: 'c',
    label: 'A very long label that must wrap onto several lines safely',
  },
]
const edges = [
  { from: 'a', to: 'b', label: 'writes' },
  { from: 'a', to: 'b', label: 'reads' },
  { from: 'b', to: 'c' },
  { from: 'c', to: 'c', label: 'loop' },
]

describe('layoutFlow', () => {
  it('positions every node and routes every edge, including parallel and self edges', () => {
    const flow = layoutFlow(nodes, edges, 'LR')
    expect(flow.nodes).toHaveLength(3)
    expect(flow.edges).toHaveLength(4)
    for (const node of flow.nodes) {
      expect(Number.isFinite(node.x) && Number.isFinite(node.y)).toBe(true)
    }
    for (const edge of flow.edges) expect(edge.points.length).toBeGreaterThan(1)
    expect(flow.edges.filter((e) => e.labelBox)).toHaveLength(3)
    expect(flow.width).toBeGreaterThan(0)
  })

  it('flows left to right or top to bottom', () => {
    const lr = layoutFlow(nodes, edges, 'LR')
    const tb = layoutFlow(nodes, edges, 'TB')
    const x = (l: typeof lr, key: string) =>
      l.nodes.find((n) => n.key === key)!.x
    const y = (l: typeof lr, key: string) =>
      l.nodes.find((n) => n.key === key)!.y
    expect(x(lr, 'a')).toBeLessThan(x(lr, 'b'))
    expect(y(tb, 'a')).toBeLessThan(y(tb, 'b'))
  })

  it('is deterministic', () => {
    expect(layoutFlow(nodes, edges, 'LR')).toEqual(
      layoutFlow(nodes, edges, 'LR')
    )
  })

  it('prefers the orientation that fits the container', () => {
    const wide = chooseLayout(nodes, edges, 4000)
    const narrow = chooseLayout(nodes, edges, 200)
    expect(chooseLayout(nodes, edges, null).direction).toBe('LR')
    expect(wide.width).toBeLessThanOrEqual(4000)
    expect(narrow.width).toBeLessThanOrEqual(
      Math.max(
        layoutFlow(nodes, edges, 'LR').width,
        layoutFlow(nodes, edges, 'TB').width
      )
    )
  })
})

describe('wrapLabel', () => {
  it('wraps words, splits long tokens and caps at four lines', () => {
    expect(wrapLabel('Short')).toEqual(['Short'])
    expect(wrapLabel('x'.repeat(50)).every((line) => line.length <= 22)).toBe(
      true
    )
    const many = wrapLabel('word '.repeat(60))
    expect(many).toHaveLength(4)
    expect(many[3]).toMatch(/…$/)
  })
})

describe('edgePath', () => {
  it('builds a smooth path through route points', () => {
    expect(
      edgePath([
        { x: 0, y: 0 },
        { x: 10, y: 10 },
      ])
    ).toBe('M0,0 L10,10')
    expect(
      edgePath([
        { x: 0, y: 0 },
        { x: 5, y: 0 },
        { x: 10, y: 10 },
      ])
    ).toContain('Q5,0')
    expect(edgePath([])).toBe('')
  })
})
