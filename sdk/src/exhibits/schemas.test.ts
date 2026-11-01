import { describe, expect, it } from 'vitest'

import {
  barChartSchema,
  fileTreeSchema,
  flowDiagramSchema,
  groupPieSegments,
  pieChartSchema,
} from './schemas.js'

describe('exhibit data schemas', () => {
  it('requires one value per category and finite values', () => {
    const chart = {
      categories: ['A', 'B'],
      series: [{ id: 's', name: 'Series', values: [1, 2] }],
    }
    expect(barChartSchema.safeParse(chart).success).toBe(true)
    expect(
      barChartSchema.safeParse({
        ...chart,
        series: [{ ...chart.series[0], values: [1] }],
      }).success
    ).toBe(false)
    expect(
      barChartSchema.safeParse({
        ...chart,
        series: [{ ...chart.series[0], values: [1, Infinity] }],
      }).success
    ).toBe(false)
  })

  it('requires a positive pie total and groups excess segments', () => {
    expect(
      pieChartSchema.safeParse({ segments: [{ label: 'A', value: 0 }] }).success
    ).toBe(false)
    expect(
      pieChartSchema.safeParse({ segments: [{ label: 'A', value: -1 }] })
        .success
    ).toBe(false)
    const segments = Array.from({ length: 8 }, (_, index) => ({
      label: String(index),
      value: index + 1,
    }))
    expect(groupPieSegments(segments)).toEqual([
      ...segments.slice(0, 5),
      { label: 'Other', value: 21 },
    ])
  })

  it('rejects duplicate flow nodes and dangling edges', () => {
    const flow = {
      nodes: [
        { id: 'a', label: 'A' },
        { id: 'b', label: 'B' },
      ],
      edges: [{ from: 'a', to: 'b' }],
    }
    expect(flowDiagramSchema.safeParse(flow).success).toBe(true)
    expect(
      flowDiagramSchema.safeParse({
        ...flow,
        nodes: [flow.nodes[0], flow.nodes[0]],
      }).success
    ).toBe(false)
    expect(
      flowDiagramSchema.safeParse({
        ...flow,
        edges: [{ from: 'a', to: 'missing' }],
      }).success
    ).toBe(false)
  })

  it.each([
    '/absolute',
    '../secret',
    'src/../secret',
    'C:/secret',
    'src\\secret',
  ])('rejects unsafe tree path %s', (path) => {
    expect(
      fileTreeSchema.safeParse({ entries: [{ path, kind: 'file' }] }).success
    ).toBe(false)
  })
})
