'use client'

import * as React from 'react'

import { ChevronDown, X } from '@/components/ui/icons'
import { cn } from '@/lib/utils'
import { Button } from '@/design-system/primitives/button'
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

export interface PickerOption {
  value: string
  label: string
  /** Groups options under a heading. */
  group?: string
}

function groupOptions(options: readonly PickerOption[]) {
  const groups = new Map<string, PickerOption[]>()
  for (const option of options) {
    const key = option.group ?? ''
    const list = groups.get(key)
    if (list) list.push(option)
    else groups.set(key, [option])
  }
  return Array.from(groups.entries())
}

function PickerList({
  options,
  selected,
  onSelect,
  placeholder,
}: {
  options: readonly PickerOption[]
  selected: ReadonlySet<string>
  onSelect: (value: string) => void
  placeholder: string
}) {
  return (
    <Command className="p-0">
      <CommandInput placeholder={placeholder} aria-label={placeholder} />
      <CommandList>
        <CommandEmpty>No matches found.</CommandEmpty>
        {groupOptions(options).map(([heading, items]) => (
          <CommandGroup key={heading} heading={heading || undefined}>
            {items.map((option) => (
              <CommandItem
                key={option.value}
                value={`${option.label} ${option.value}`}
                data-checked={selected.has(option.value)}
                onSelect={() => onSelect(option.value)}
              >
                {option.label}
              </CommandItem>
            ))}
          </CommandGroup>
        ))}
      </CommandList>
    </Command>
  )
}

/** A searchable single-choice list in a popover (the filter row's field and operator). */
export function SinglePicker({
  options,
  value,
  onChange,
  label,
  placeholder = 'Search…',
  className,
}: {
  options: readonly PickerOption[]
  value: string
  onChange: (value: string) => void
  /** Accessible name, such as "Field". */
  label: string
  placeholder?: string
  className?: string
}) {
  const [open, setOpen] = React.useState(false)
  const current = options.find((option) => option.value === value)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="outline"
            size="sm"
            role="combobox"
            aria-label={label}
            aria-expanded={open}
            className={cn(
              'h-9 min-w-0 justify-between gap-2 font-normal',
              className
            )}
          />
        }
      >
        <span className="truncate">{current?.label ?? value}</span>
        <ChevronDown
          aria-hidden="true"
          className="size-4 shrink-0 opacity-60"
        />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 gap-0 p-0">
        <PickerList
          options={options}
          selected={new Set([value])}
          placeholder={placeholder}
          onSelect={(next) => {
            onChange(next)
            setOpen(false)
          }}
        />
      </PopoverContent>
    </Popover>
  )
}

/** Removable chips with a type-ahead list (the filter row's option values). */
export function MultiPicker({
  options,
  values,
  onChange,
  label,
}: {
  options: readonly PickerOption[]
  values: readonly string[]
  onChange: (values: string[]) => void
  label: string
}) {
  const [open, setOpen] = React.useState(false)
  const labelOf = (value: string) =>
    options.find((option) => option.value === value)?.label ?? value
  return (
    <div
      role="group"
      aria-label={label}
      className="border-line-strong bg-raised flex min-h-9 min-w-0 flex-1 flex-wrap items-center gap-1 rounded-md border px-1.5 py-1"
    >
      {values.map((value) => (
        <span
          key={value}
          data-slot="filter-chip"
          className="bg-filled text-fg inline-flex items-center gap-1 rounded-sm py-0.5 pr-0.5 pl-2 text-xs"
        >
          {labelOf(value)}
          <button
            type="button"
            aria-label={`Remove ${labelOf(value)}`}
            onClick={() => onChange(values.filter((item) => item !== value))}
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
              aria-label={`Add ${label.toLowerCase()}`}
              className="text-fg-muted hover:text-fg min-w-16 flex-1 rounded-sm px-1 text-left text-xs focus-visible:outline-2 focus-visible:outline-(--console-focus)"
            />
          }
        >
          {values.length === 0 ? 'Select…' : 'Add…'}
        </PopoverTrigger>
        <PopoverContent align="start" className="w-64 gap-0 p-0">
          <PickerList
            options={options}
            selected={new Set(values)}
            placeholder="Search…"
            onSelect={(next) =>
              onChange(
                values.includes(next)
                  ? values.filter((item) => item !== next)
                  : [...values, next]
              )
            }
          />
        </PopoverContent>
      </Popover>
    </div>
  )
}
