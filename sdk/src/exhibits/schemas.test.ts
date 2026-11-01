import { describe, expect, it } from 'vitest'
import { richDocDecisionDataSchema } from '../richdoc/schema.js'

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
import {
  lineChartSchema,
  metricRowSchema,
  statesDiagramSchema,
  codeDiffSchema,
  workIssuesSchema,
  workDependenciesSchema,
  prStatusSchema,
  runProgressSchema,
} from './schemas.js'

describe('additional exhibit contracts', () => {
  it('rejects duplicate decision option IDs', () => {
    expect(
      richDocDecisionDataSchema.safeParse({
        title: [{ type: 'text', text: 'Choose' }],
        content: [{ type: 'text', text: 'Context' }],
        status: 'proposed',
        options: [
          { id: 'a', label: 'First' },
          { id: 'a', label: 'Second' },
        ],
      }).success
    ).toBe(false)
  })
  it('rejects line points that do not match the axis', () => {
    expect(
      lineChartSchema.safeParse({
        xAxis: { type: 'time' },
        yAxis: {},
        series: [{ id: 'a', name: 'A', points: [{ x: 'invalid', y: 1 }] }],
      }).success
    ).toBe(false)
  })
  it('rejects more than 500 line points across series', () => {
    expect(
      lineChartSchema.safeParse({
        xAxis: { type: 'number' },
        yAxis: {},
        series: [
          {
            id: 'a',
            name: 'A',
            points: Array.from({ length: 501 }, (_, x) => ({ x, y: 1 })),
          },
        ],
      }).success
    ).toBe(false)
  })
  it('rejects unknown states and duplicate state IDs', () => {
    expect(
      statesDiagramSchema.safeParse({
        states: [
          { id: 'a', label: 'A' },
          { id: 'a', label: 'B' },
        ],
        transitions: [{ from: 'a', to: 'missing', event: 'Go' }],
        initial: 'missing',
      }).success
    ).toBe(false)
  })
  it('enforces metric and diff limits', () => {
    expect(
      metricRowSchema.safeParse({
        metrics: Array.from({ length: 7 }, () => ({ label: 'A', value: 1 })),
      }).success
    ).toBe(false)
    expect(
      codeDiffSchema.safeParse({
        file: 'a',
        before: 'x'.repeat(20001),
        after: '',
      }).success
    ).toBe(false)
  })

  it('enforces work.issues limits and schema constraints', () => {
    expect(
      workIssuesSchema.safeParse({
        issues: [{ id: 'iss_1', label: 'First' }],
      }).success
    ).toBe(true)
    expect(workIssuesSchema.safeParse({ issues: [] }).success).toBe(false)
    expect(
      workIssuesSchema.safeParse({
        issues: Array.from({ length: 51 }, (_, i) => ({
          id: `iss_${i}`,
          label: `Issue ${i}`,
        })),
      }).success
    ).toBe(false)
  })

  it('enforces work.dependencies limits, unique IDs, and edge constraints', () => {
    const valid = {
      issues: [
        { id: 'iss_1', label: 'Issue 1' },
        { id: 'iss_2', label: 'Issue 2' },
      ],
      edges: [{ from: 'iss_1', to: 'iss_2' }],
    }
    expect(workDependenciesSchema.safeParse(valid).success).toBe(true)

    // Also accepts nodes alias
    expect(
      workDependenciesSchema.safeParse({
        nodes: valid.issues,
        edges: valid.edges,
      }).success
    ).toBe(true)

    // Rejects duplicate issue IDs
    expect(
      workDependenciesSchema.safeParse({
        issues: [
          { id: 'iss_1', label: 'First' },
          { id: 'iss_1', label: 'Duplicate' },
        ],
        edges: [],
      }).success
    ).toBe(false)

    // Rejects unknown edge endpoints
    expect(
      workDependenciesSchema.safeParse({
        issues: [{ id: 'iss_1', label: 'Single' }],
        edges: [{ from: 'iss_1', to: 'iss_missing' }],
      }).success
    ).toBe(false)

    // Enforces max 40 issues
    expect(
      workDependenciesSchema.safeParse({
        issues: Array.from({ length: 41 }, (_, i) => ({
          id: `iss_${i}`,
          label: `Issue ${i}`,
        })),
        edges: [],
      }).success
    ).toBe(false)
  })

  it('validates pr.status and run.progress schemas', () => {
    expect(
      prStatusSchema.safeParse({ id: 'pr_101', label: 'PR #101' }).success
    ).toBe(true)
    expect(prStatusSchema.safeParse({ id: '', label: 'PR' }).success).toBe(
      false
    )
    expect(prStatusSchema.safeParse({ id: 'pr_1' }).success).toBe(false)

    expect(
      runProgressSchema.safeParse({ id: 'run_5', label: 'Run #5' }).success
    ).toBe(true)
    expect(runProgressSchema.safeParse({ id: '', label: 'Run' }).success).toBe(
      false
    )
    expect(runProgressSchema.safeParse({ id: 'run_5' }).success).toBe(false)
  })
})
