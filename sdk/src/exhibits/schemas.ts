import { z } from 'zod'

const label = z.string().trim().min(1).max(200)
const id = z.string().trim().min(1).max(64)
const valueFormat = z.enum(['number', 'percent', 'currency']).optional()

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
