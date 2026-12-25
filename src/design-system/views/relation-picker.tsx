'use client'

import * as React from 'react'
import {
  DYNAMIC_USER_VALUE,
  type ResourceViewField,
  type ViewConditionValue,
} from '@876/projects/views'

import { X } from '@/components/ui/icons'
import { useOptionalResourceView } from '@/components/ui/views/resource-view-context'
import type { RelationOptionsPage } from '@/components/ui/views/use-resource-view'
import { Checkbox } from '@/design-system/forms/checkbox'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/design-system/overlays/command'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/design-system/overlays/popover'

const SEARCH_DEBOUNCE_MS = 250

/**
 * The value of a relation field: chips for the chosen records and a search the
 * server answers one page at a time. A field that names people also offers the
 * person looking at the view.
 */
export function RelationPicker({
  field,
  value,
  onChange,
  idPrefix,
}: {
  field: ResourceViewField
  value: ViewConditionValue | undefined
  onChange: (value: ViewConditionValue | undefined) => void
  idPrefix: string
}) {
  const view = useOptionalResourceView()
  const load = view?.loadFieldOptions
  const labels = view?.relationLabels[field.id]
  const isCurrentUser = value === DYNAMIC_USER_VALUE
  const ids = Array.isArray(value) ? value.map(String) : []
  const [open, setOpen] = React.useState(false)
  const [query, setQuery] = React.useState('')
  const [page, setPage] = React.useState<RelationOptionsPage | null>(null)
  const [loading, setLoading] = React.useState(false)

  React.useEffect(() => {
    if (!open || !load) return
    let active = true
    const timer = setTimeout(
      () => {
        setLoading(true)
        void load({ field: field.id, ...(query ? { q: query } : {}) }).then(
          (next) => {
            if (!active) return
            setPage(next)
            setLoading(false)
          }
        )
      },
      query ? SEARCH_DEBOUNCE_MS : 0
    )
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [open, query, load, field.id])

  async function loadMore() {
    if (!load || !page?.nextCursor) return
    setLoading(true)
    const next = await load({
      field: field.id,
      ...(query ? { q: query } : {}),
      cursor: page.nextCursor,
    })
    setLoading(false)
    if (next)
      setPage({
        options: [...page.options, ...next.options],
        nextCursor: next.nextCursor,
      })
  }

  function toggle(id: string) {
    const next = ids.includes(id)
      ? ids.filter((item) => item !== id)
      : [...ids, id]
    onChange(next.length > 0 ? next : undefined)
  }

  // A name still on its way shows as such, never as a raw ID.
  const labelOf = (id: string) => labels?.[id] ?? 'Loading…'

  return (
    <div className="space-y-2">
      {field.record === 'person' ? (
        <label
          htmlFor={`${idPrefix}-current-user`}
          className="flex cursor-pointer items-center gap-2 text-xs"
        >
          <Checkbox
            id={`${idPrefix}-current-user`}
            checked={isCurrentUser}
            onCheckedChange={(checked) =>
              onChange(checked ? DYNAMIC_USER_VALUE : undefined)
            }
          />
          <span>Current user</span>
        </label>
      ) : null}
      {!isCurrentUser ? (
        <div
          role="group"
          aria-label={`${field.label} values`}
          className="border-line-strong bg-raised flex min-h-9 min-w-0 flex-wrap items-center gap-1 rounded-md border px-1.5 py-1"
        >
          {ids.map((id) => (
            <span
              key={id}
              data-slot="filter-chip"
              className="bg-filled text-fg inline-flex items-center gap-1 rounded-sm py-0.5 pr-0.5 pl-2 text-xs"
            >
              {labelOf(id)}
              <button
                type="button"
                aria-label={`Remove ${labelOf(id)}`}
                onClick={() => toggle(id)}
                className="hover:bg-hover rounded-sm p-0.5 focus-visible:outline-2 focus-visible:outline-(--console-focus)"
              >
                <X aria-hidden="true" className="size-3" />
              </button>
            </span>
          ))}
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger
              render={
                <button
                  type="button"
                  aria-label={`Add ${field.label.toLowerCase()}`}
                  className="text-fg-muted hover:text-fg min-w-16 flex-1 rounded-sm px-1 text-left text-xs focus-visible:outline-2 focus-visible:outline-(--console-focus)"
                />
              }
            >
              {ids.length === 0 ? 'Any, or select…' : 'Add…'}
            </PopoverTrigger>
            <PopoverContent align="start" className="w-64 gap-0 p-0">
              <Command shouldFilter={false} className="p-0">
                <CommandInput
                  value={query}
                  onValueChange={setQuery}
                  placeholder="Search…"
                  aria-label={`Search ${field.label.toLowerCase()}`}
                />
                <CommandList>
                  <CommandEmpty>
                    {loading
                      ? 'Searching…'
                      : page
                        ? 'No matches found.'
                        : 'Could not search. Try again.'}
                  </CommandEmpty>
                  <CommandGroup>
                    {(page?.options ?? []).map((option) => (
                      <CommandItem
                        key={option.value}
                        value={option.value}
                        data-checked={ids.includes(option.value)}
                        onSelect={() => toggle(option.value)}
                      >
                        {option.label}
                      </CommandItem>
                    ))}
                    {page?.nextCursor ? (
                      <CommandItem
                        value="__more__"
                        onSelect={() => void loadMore()}
                      >
                        Show more
                      </CommandItem>
                    ) : null}
                  </CommandGroup>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
        </div>
      ) : null}
    </div>
  )
}
