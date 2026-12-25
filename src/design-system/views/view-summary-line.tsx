'use client'

import { cn } from '@/lib/utils'
import {
  isViewGroup,
  type ResourceViewField,
  type ViewCondition,
  type ViewGroup,
} from '@876/projects/views'
import { X } from '@/components/ui/icons'
import {
  describeCondition,
  pruneFilterGroup,
  type MoneyFormatter,
} from '@/components/ui/views/filter-utils'

export interface ViewSummaryLineProps {
  filter?: ViewGroup
  query?: string
  fieldsById: Readonly<Record<string, ResourceViewField>>
  displayChanged: boolean
  isModified?: boolean
  onDiscard?: () => void
  canEdit: boolean
  saving?: boolean
  chipsOnly?: boolean
  formatMoney?: MoneyFormatter
  onChange: (filter: ViewGroup | undefined) => void
  onClearQuery: () => void
  onOpen: (path?: number[]) => void
  onClear: () => void
  onSave: () => void
  onSaveAsNew: () => void
}

export function ViewSummaryLine({
  filter,
  query,
  fieldsById,
  displayChanged,
  isModified = false,
  onDiscard,
  canEdit,
  saving,
  chipsOnly = false,
  formatMoney,
  onChange,
  onClearQuery,
  onOpen,
  onClear,
  onSave,
  onSaveAsNew,
}: ViewSummaryLineProps) {
  const conditions: { condition: ViewCondition; path: number[] }[] = []
  function collect(group: ViewGroup, path: number[]) {
    group.conditions.forEach((node, index) => {
      const next = [...path, index]
      if (isViewGroup(node)) collect(node, next)
      else conditions.push({ condition: node, path: next })
    })
  }
  if (filter) collect(filter, [])
  const tokens = [
    ...(query
      ? [{ label: `Search: ${query}`, remove: onClearQuery, path: undefined }]
      : []),
    ...conditions.map(({ condition, path }) => {
      return {
        label: describeCondition(condition, fieldsById, formatMoney),
        path,
        remove: () => {
          function remove(group: ViewGroup, depth: number): ViewGroup {
            return {
              ...group,
              conditions: group.conditions.flatMap((node, index) => {
                if (index !== path[depth]) return [node]
                if (depth === path.length - 1) return []
                return isViewGroup(node) ? [remove(node, depth + 1)] : [node]
              }),
            }
          }
          if (filter) onChange(pruneFilterGroup(remove(filter, 0)))
        },
      }
    }),
  ]
  if (!tokens.length && (chipsOnly || (!displayChanged && !isModified)))
    return null
  return (
    <div
      data-slot="view-summary-line"
      className={cn(
        'text-fg-muted flex flex-wrap items-center gap-x-2 gap-y-1 text-xs',
        // The chips sit on the controls row beside the search, which sets
        // the row's edges and gaps; the full line keeps its own padding.
        !chipsOnly && 'px-card pb-3'
      )}
    >
      {tokens.slice(0, 3).map((token, index) => (
        <span key={index} className="inline-flex items-center gap-1">
          {index > 0 ? <span aria-hidden="true">·</span> : null}
          <button
            type="button"
            className="hover:text-fg"
            onClick={() => onOpen(token.path)}
          >
            {token.label}
          </button>
          <button
            type="button"
            aria-label={`Remove ${token.label}`}
            onClick={token.remove}
          >
            <X aria-hidden="true" className="size-3.5" />
          </button>
        </span>
      ))}
      {tokens.length > 3 ? (
        <button type="button" onClick={() => onOpen()}>
          and {tokens.length - 3} more
        </button>
      ) : null}
      {!chipsOnly ? (
        <>
          {isModified ? (
            <>
              <span>Modified</span>
              <button type="button" disabled={saving} onClick={onDiscard}>
                Discard
              </button>
              {canEdit ? (
                <button type="button" disabled={saving} onClick={onSaveAsNew}>
                  Save as new
                </button>
              ) : null}
            </>
          ) : null}
          {displayChanged ? <span>Fields changed</span> : null}
          <button type="button" disabled={saving} onClick={onClear}>
            Clear
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={canEdit ? onSave : onSaveAsNew}
          >
            {canEdit ? 'Save changes' : 'Save as view'}
          </button>
        </>
      ) : null}
    </div>
  )
}
