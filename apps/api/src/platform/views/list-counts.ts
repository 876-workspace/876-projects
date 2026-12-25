import {
  LIST_VIEW_COUNTS_MAX_VIEWS,
  type ResourceCounts,
  type ResourceViewFields,
} from '@876/projects/list-views'
import {
  filterableFields,
  type ResourceViewsDefinition,
} from '@876/projects/views'

import { getError, type ProjectsError } from '../../http/errors.js'
import type { PrismaWhere } from './compile.js'
import type { ListViewParams } from './resolve-list-query.js'

export type ListCountsParams = {
  view?: string
  filter?: string
  views?: string
  group?: string
}

type Result<T> = { data: T; error: null } | { data: null; error: ProjectsError }

/**
 * Counts for a list's views in one batch, or per group value for one view.
 * `resolve` applies the same conditions and scope as the list itself.
 */
export async function listCounts(input: {
  resource: ResourceViewsDefinition
  params: ListCountsParams
  resolve: (params: ListViewParams) => Promise<Result<PrismaWhere>>
  /** Null for a count that can't be had; the view then shows none. */
  countAll: (wheres: PrismaWhere[]) => Promise<Array<number | null>>
  /** Database column for each field the list can group by. */
  groupColumns: Readonly<Record<string, string>>
  countBy: (
    column: string,
    where: PrismaWhere
  ) => Promise<Array<{ value: unknown; count: number }>>
}): Promise<Result<ResourceCounts>> {
  const { resource, params } = input

  if (params.group !== undefined) {
    const column = Object.hasOwn(input.groupColumns, params.group)
      ? input.groupColumns[params.group]
      : undefined
    if (!column)
      return {
        data: null,
        error: getError('views/unknown-field', { param: 'group' }),
      }
    const where = await input.resolve({
      view: params.view,
      filter: params.filter,
    })
    if (where.error !== null) return where
    const rows = await input.countBy(column, where.data)
    return {
      data: {
        object: 'group_counts',
        group: params.group,
        data: rows.map((row) => ({
          value:
            typeof row.value === 'string' || typeof row.value === 'boolean'
              ? row.value
              : null,
          count: row.count,
        })),
      },
      error: null,
    }
  }

  // `views` holds references, like `view`, so saved views count too.
  const refs = (
    params.views
      ? params.views.split(',').filter(Boolean)
      : resource.systemViews.map((view) => `system:${view.id}`)
  ).slice(0, LIST_VIEW_COUNTS_MAX_VIEWS)

  const wheres: PrismaWhere[] = []
  for (const ref of refs) {
    const where = await input.resolve({ view: ref, filter: params.filter })
    if (where.error !== null) return where
    wheres.push(where.data)
  }
  const counts = await input.countAll(wheres)
  return {
    data: {
      object: 'view_counts',
      data: refs.flatMap((view, index) => {
        const count = counts[index] ?? null
        return count === null ? [] : [{ view, count }]
      }),
    },
    error: null,
  }
}

/** The list's filterable fields, with the options only this organization has. */
export function viewFields(
  resource: ResourceViewsDefinition,
  options: Readonly<
    Record<string, ReadonlyArray<{ value: string; label: string }>>
  >
): ResourceViewFields {
  return {
    object: 'view_fields',
    data: filterableFields(resource).map((field) => {
      const values = options[field.id] ?? field.options
      return {
        id: field.id,
        label: field.label,
        type: field.type,
        filterable: field.filterable,
        group: field.group,
        ...(field.groupable ? { groupable: true } : {}),
        ...(field.operators ? { operators: [...field.operators] } : {}),
        ...(values ? { options: [...values] } : {}),
      }
    }),
  }
}
