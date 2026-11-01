import { z } from 'zod'

const label = z.string().trim().min(1).max(200)
const id = z.string().trim().min(1).max(64)
const valueFormat = z.enum(['number', 'percent', 'currency']).optional()

export const lineChartSchema = z
  .strictObject({
    xAxis: z.strictObject({
      label: label.optional(),
      type: z.enum(['number', 'time', 'category']),
    }),
    yAxis: z.strictObject({ label: label.optional(), valueFormat }),
    series: z
      .array(
        z.strictObject({
          id,
          name: label,
          points: z
            .array(
              z.strictObject({
                x: z.union([z.string(), z.number().finite()]),
                y: z.number().finite(),
              })
            )
            .min(1)
            .max(500),
        })
      )
      .min(1)
      .max(6),
  })
  .superRefine((data, ctx) => {
    if (data.series.reduce((n, s) => n + s.points.length, 0) > 500)
      ctx.addIssue({
        code: 'custom',
        path: ['series'],
        message: 'At most 500 points are allowed.',
      })
    data.series.forEach((s, i) =>
      s.points.forEach((p, j) => {
        const valid =
          data.xAxis.type === 'number'
            ? typeof p.x === 'number'
            : typeof p.x === 'string' &&
              (data.xAxis.type !== 'time' ||
                Number.isFinite(Date.parse(p.x))) &&
              p.x.trim().length > 0
        if (!valid)
          ctx.addIssue({
            code: 'custom',
            path: ['series', i, 'points', j, 'x'],
            message: 'Point must match the x axis type.',
          })
      })
    )
  })

export const metricRowSchema = z.strictObject({
  metrics: z
    .array(
      z.strictObject({
        label,
        value: z.union([z.string().max(200), z.number().finite()]),
        unit: label.optional(),
        delta: z.number().finite().optional(),
      })
    )
    .min(1)
    .max(6),
})

export const statesDiagramSchema = z
  .strictObject({
    states: z
      .array(
        z.strictObject({
          id,
          label,
          description: z.string().max(2000).optional(),
          terminal: z.boolean().optional(),
        })
      )
      .min(1)
      .max(30),
    transitions: z
      .array(
        z.strictObject({
          from: id,
          to: id,
          event: label,
          condition: label.optional(),
        })
      )
      .max(80),
    initial: id.optional(),
  })
  .superRefine((data, ctx) => {
    const ids = new Set(data.states.map((s) => s.id))
    if (ids.size !== data.states.length)
      ctx.addIssue({
        code: 'custom',
        path: ['states'],
        message: 'State IDs must be unique.',
      })
    if (data.initial && !ids.has(data.initial))
      ctx.addIssue({
        code: 'custom',
        path: ['initial'],
        message: 'Initial state must exist.',
      })
    data.transitions.forEach((t, i) => {
      for (const key of ['from', 'to'] as const)
        if (!ids.has(t[key]))
          ctx.addIssue({
            code: 'custom',
            path: ['transitions', i, key],
            message: 'Transition references an unknown state.',
          })
    })
  })

export const codeDiffSchema = z.strictObject({
  file: label,
  language: label.optional(),
  before: z.string().max(20000),
  after: z.string().max(20000),
})

export const barChartSchema = z
  .strictObject({
    categories: z.array(label).min(1).max(30),
    series: z
      .array(
        z.strictObject({
          id,
          name: label,
          values: z.array(z.number().finite()).max(30),
        })
      )
      .min(1)
      .max(6),
    orientation: z.enum(['horizontal', 'vertical']).optional(),
    stacked: z.boolean().optional(),
    valueFormat,
  })
  .superRefine((data, ctx) => {
    data.series.forEach((series, index) => {
      if (series.values.length !== data.categories.length) {
        ctx.addIssue({
          code: 'custom',
          path: ['series', index, 'values'],
          message: 'Values must match the number of categories.',
        })
      }
    })
  })

export const pieChartSchema = z
  .strictObject({
    segments: z
      .array(
        z.strictObject({ label, value: z.number().finite().nonnegative() })
      )
      .min(1)
      .max(300),
    valueFormat,
  })
  .superRefine((data, ctx) => {
    if (!data.segments.some((segment) => segment.value > 0)) {
      ctx.addIssue({
        code: 'custom',
        path: ['segments'],
        message: 'At least one segment must have a positive value.',
      })
    }
    if (
      !Number.isFinite(
        data.segments.reduce((sum, segment) => sum + segment.value, 0)
      )
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['segments'],
        message: 'The segment total must be finite.',
      })
    }
  })

export function groupPieSegments<T extends { label: string; value: number }>(
  segments: T[]
): Array<{ label: string; value: number }> {
  if (segments.length <= 6) return segments
  return [
    ...segments.slice(0, 5),
    {
      label: 'Other',
      value: segments.slice(5).reduce((sum, segment) => sum + segment.value, 0),
    },
  ]
}

export const flowDiagramSchema = z
  .strictObject({
    nodes: z
      .array(
        z.strictObject({
          id,
          label,
          description: z.string().max(2000).optional(),
          kind: label.optional(),
          status: label.optional(),
          group: label.optional(),
        })
      )
      .min(1)
      .max(40),
    edges: z
      .array(z.strictObject({ from: id, to: id, label: label.optional() }))
      .max(80),
    direction: z.enum(['horizontal', 'vertical']).optional(),
  })
  .superRefine((data, ctx) => {
    const ids = new Set(data.nodes.map((node) => node.id))
    if (ids.size !== data.nodes.length)
      ctx.addIssue({
        code: 'custom',
        path: ['nodes'],
        message: 'Node IDs must be unique.',
      })
    data.edges.forEach((edge, index) => {
      for (const endpoint of ['from', 'to'] as const) {
        if (!ids.has(edge[endpoint]))
          ctx.addIssue({
            code: 'custom',
            path: ['edges', index, endpoint],
            message: 'Edge references an unknown node.',
          })
      }
    })
  })

const relativePath = z
  .string()
  .min(1)
  .max(500)
  .refine(
    (path) =>
      !path.startsWith('/') &&
      !path.includes('\\') &&
      !path
        .split('/')
        .some((part) => part === '..' || part === '' || part === '.') &&
      !/^[A-Za-z]:/.test(path),
    'Path must be relative and contain no traversal segments.'
  )

export const fileTreeSchema = z.strictObject({
  root: label.optional(),
  entries: z
    .array(
      z.strictObject({
        path: relativePath,
        kind: z.enum(['file', 'directory']),
        change: z.enum(['added', 'changed', 'removed']).optional(),
        note: z.string().max(2000).optional(),
      })
    )
    .min(1)
    .max(300),
})

export const workIssuesSchema = z.strictObject({
  issues: z
    .array(
      z.strictObject({
        id,
        label,
        kind: z.literal('issue').optional(),
      })
    )
    .min(1)
    .max(50),
})
export type WorkIssuesData = z.infer<typeof workIssuesSchema>

const workDependencyNodeSchema = z.strictObject({
  id,
  label,
  kind: z.literal('issue').optional(),
})

const workDependencyEdgeSchema = z.strictObject({
  from: id,
  to: id,
  label: label.optional(),
})

export const workDependenciesSchema = z
  .union([
    z.strictObject({
      issues: z.array(workDependencyNodeSchema).min(1).max(40),
      edges: z.array(workDependencyEdgeSchema).max(80),
      direction: z.enum(['horizontal', 'vertical']).optional(),
    }),
    z.strictObject({
      nodes: z.array(workDependencyNodeSchema).min(1).max(40),
      edges: z.array(workDependencyEdgeSchema).max(80),
      direction: z.enum(['horizontal', 'vertical']).optional(),
    }),
  ])
  .superRefine((data, ctx) => {
    const items = 'issues' in data ? data.issues : data.nodes
    const ids = new Set(items.map((i) => i.id))
    if (ids.size !== items.length) {
      ctx.addIssue({
        code: 'custom',
        path: ['issues' in data ? 'issues' : 'nodes'],
        message: 'Issue IDs must be unique.',
      })
    }
    data.edges.forEach((edge, index) => {
      for (const endpoint of ['from', 'to'] as const) {
        if (!ids.has(edge[endpoint])) {
          ctx.addIssue({
            code: 'custom',
            path: ['edges', index, endpoint],
            message: 'Edge references an unknown issue.',
          })
        }
      }
    })
  })
export type WorkDependenciesData = z.infer<typeof workDependenciesSchema>

export const prStatusSchema = z.strictObject({
  id,
  label,
  kind: z.literal('pull-request').optional(),
})
export type PrStatusData = z.infer<typeof prStatusSchema>

export const runProgressSchema = z.strictObject({
  id,
  label,
  kind: z.literal('run').optional(),
})
export type RunProgressData = z.infer<typeof runProgressSchema>

export const scenariosSchema = z
  .strictObject({
    inputs: z
      .array(
        z.strictObject({
          id,
          label,
          options: z.array(z.strictObject({ id, label })).min(1).max(6),
        })
      )
      .min(1)
      .max(4),
    outcomes: z
      .array(
        z.strictObject({
          when: z.record(z.string(), z.string()),
          metrics: z
            .array(
              z.strictObject({
                label,
                value: z.union([z.string().max(200), z.number().finite()]),
                unit: label.optional(),
              })
            )
            .min(1)
            .max(12),
          note: z.string().max(2000).optional(),
        })
      )
      .min(1)
      .max(100),
  })
  .superRefine((data, ctx) => {
    const ids = new Set(data.inputs.map((input) => input.id))
    if (
      ids.size !== data.inputs.length ||
      data.inputs.some(
        (input) =>
          new Set(input.options.map((option) => option.id)).size !==
          input.options.length
      )
    )
      ctx.addIssue({
        code: 'custom',
        message: 'Input and option IDs must be unique.',
      })
    const combinations = data.inputs.reduce(
      (count, input) => count * input.options.length,
      1
    )
    const seen = new Set<string>()
    data.outcomes.forEach((outcome, index) => {
      const valid =
        Object.keys(outcome.when).length === data.inputs.length &&
        data.inputs.every((input) =>
          input.options.some((option) => option.id === outcome.when[input.id])
        )
      const key = JSON.stringify(
        data.inputs.map((input) => outcome.when[input.id])
      )
      if (!valid || seen.has(key))
        ctx.addIssue({
          code: 'custom',
          path: ['outcomes', index, 'when'],
          message: 'Each outcome must match a distinct complete combination.',
        })
      seen.add(key)
    })
    if (combinations !== data.outcomes.length)
      ctx.addIssue({
        code: 'custom',
        path: ['outcomes'],
        message: 'Every combination requires exactly one outcome.',
      })
  })

export const stepsSchema = z.strictObject({
  steps: z
    .array(
      z.strictObject({
        title: label,
        body: z.string().min(1).max(4000),
        diagram: flowDiagramSchema.optional(),
      })
    )
    .min(1)
    .max(12),
})
export const tradeoffsSchema = z
  .strictObject({
    criteria: z.array(z.strictObject({ id, label })).min(1).max(12),
    options: z
      .array(
        z.strictObject({
          label,
          ratings: z
            .array(
              z.strictObject({
                criterion: id,
                rating: z.enum(['strong', 'ok', 'weak']),
                note: z.string().max(2000).optional(),
              })
            )
            .min(1)
            .max(12),
        })
      )
      .min(1)
      .max(12),
  })
  .superRefine((data, ctx) => {
    const ids = new Set(data.criteria.map((c) => c.id))
    if (ids.size !== data.criteria.length)
      ctx.addIssue({
        code: 'custom',
        path: ['criteria'],
        message: 'Criterion IDs must be unique.',
      })
    data.options.forEach((option, index) => {
      if (
        option.ratings.length !== ids.size ||
        new Set(option.ratings.map((r) => r.criterion)).size !== ids.size ||
        option.ratings.some((r) => !ids.has(r.criterion))
      )
        ctx.addIssue({
          code: 'custom',
          path: ['options', index, 'ratings'],
          message: 'Provide one rating per criterion.',
        })
    })
  })
export const sequenceSchema = z
  .strictObject({
    actors: z.array(z.strictObject({ id, label })).min(1).max(12),
    messages: z
      .array(z.strictObject({ from: id, to: id, label }))
      .min(1)
      .max(80),
  })
  .superRefine((data, ctx) => {
    const ids = new Set(data.actors.map((a) => a.id))
    if (ids.size !== data.actors.length)
      ctx.addIssue({
        code: 'custom',
        path: ['actors'],
        message: 'Actor IDs must be unique.',
      })
    data.messages.forEach((message, index) => {
      if (!ids.has(message.from) || !ids.has(message.to))
        ctx.addIssue({
          code: 'custom',
          path: ['messages', index],
          message: 'Message actors must exist.',
        })
    })
  })
export const dataSchemaSchema = z
  .strictObject({
    models: z
      .array(
        z.strictObject({
          id,
          label,
          fields: z
            .array(
              z.strictObject({
                name: label,
                type: label,
                note: z.string().max(2000).optional(),
                key: z.boolean().optional(),
              })
            )
            .min(1)
            .max(40),
        })
      )
      .min(1)
      .max(40),
    relationships: z
      .array(z.strictObject({ from: id, to: id, label: label.optional() }))
      .max(80),
  })
  .superRefine((data, ctx) => {
    const ids = new Set(data.models.map((model) => model.id))
    if (ids.size !== data.models.length)
      ctx.addIssue({
        code: 'custom',
        path: ['models'],
        message: 'Model IDs must be unique.',
      })
    data.relationships.forEach((relationship, index) => {
      if (!ids.has(relationship.from) || !ids.has(relationship.to))
        ctx.addIssue({
          code: 'custom',
          path: ['relationships', index],
          message: 'Relationship models must exist.',
        })
    })
  })
