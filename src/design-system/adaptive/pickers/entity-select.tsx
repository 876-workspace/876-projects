'use client'

import * as React from 'react'

import { Spinner } from '@/components/ui/components/spinner'
import { ChevronDownIcon } from '@/components/ui/icons'
import { cn } from '@/lib/utils'
import { Overlay } from '@/design-system/adaptive/overlay/overlay'
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/design-system/overlays/command'

/** The kinds of record a person can pick. */
export type EntityKind =
  'person' | 'team' | 'project' | 'goal' | 'cycle' | 'release' | 'customer'

/** One record a person can pick. */
export type EntityOption = {
  value: string
  name: string
  /** An email or key, shown muted under the name. */
  secondary?: string | null
  disabled?: boolean
}

type Props = {
  kind: EntityKind
  /** The selected option's `value`, or `''` when nothing is selected. */
  value: string
  onValueChange: (value: string, option: EntityOption | null) => void
  /** A closed list, searched on the device. */
  options?: readonly EntityOption[]
  /**
   * Server-backed search for a set too large to load. It receives an
   * `AbortSignal` and must pass it to the request. The first `options` are
   * shown until the person types.
   */
  onSearch?: (query: string, signal: AbortSignal) => Promise<EntityOption[]>
  /**
   * The current selection, for when it is not in `options` (an async result
   * that is no longer listed), so the trigger can still draw its mark.
   */
  selected?: EntityOption | null
  /** Sheet or popover title; defaults to `placeholder`. */
  title?: string
  placeholder?: string
  searchPlaceholder?: string
  emptyMessage?: string
  disabled?: boolean
  /** Lets a person go back to no selection. */
  clearLabel?: string
  size?: 'sm' | 'default'
  id?: string
  /** Submitted with the form, as a native select would. */
  name?: string
  /** Stops the form submitting while nothing is chosen. */
  required?: boolean
  'aria-label'?: string
  'aria-invalid'?: boolean
  className?: string
  debounceMs?: number
}

const TRIGGER_CLASS =
  "border-line bg-raised text-body text-fg aria-invalid:border-bad aria-invalid:ring-bad/25 flex w-full min-w-0 items-center justify-between gap-2 rounded-(--console-radius-control) border py-2 pr-3 pl-3.5 text-left whitespace-nowrap transition-[color,box-shadow] outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus) disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:ring-2 data-[size=default]:h-(--console-control) data-[size=sm]:h-(--console-control-sm) [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4"

/** A record's name, with its email or key muted underneath. */
function OptionLabel({
  name,
  secondary,
  className,
}: {
  name: string
  secondary?: string | null
  className?: string
}) {
  return (
    <span className={cn('flex min-w-0 flex-col', className)}>
      <span className="truncate">{name}</span>
      {secondary ? (
        <span className="text-fg-muted text-caption truncate">{secondary}</span>
      ) : null}
    </span>
  )
}

/**
 * A picker for one record from a list too long for a native select.
 *
 * The list opens as a sheet on a phone and a popover on a larger screen
 * (`picker` overlay), with a search box. Give it `options` for a closed set
 * or `onSearch` for a server-backed one.
 */
export function EntitySelect({
  kind,
  value,
  onValueChange,
  options = [],
  onSearch,
  selected,
  title,
  placeholder = 'Select',
  searchPlaceholder = 'Search',
  emptyMessage = 'No matches found.',
  disabled,
  clearLabel,
  size = 'default',
  id,
  name,
  required,
  'aria-label': ariaLabel,
  'aria-invalid': ariaInvalid,
  className,
  debounceMs = 250,
}: Props) {
  const overlayId = React.useId()
  const listId = `entity-select.${overlayId}.options`
  const anchor = React.useRef<HTMLButtonElement>(null)
  const [open, setOpen] = React.useState(false)
  const [query, setQuery] = React.useState('')
  const [results, setResults] = React.useState<EntityOption[] | null>(null)
  const [loading, setLoading] = React.useState(false)

  const onSearchRef = React.useRef(onSearch)
  React.useEffect(() => {
    onSearchRef.current = onSearch
  })

  // Server search: debounced, and a superseded request is aborted on the wire.
  React.useEffect(() => {
    const search = onSearchRef.current
    const trimmed = query.trim()
    if (!open || !search || !trimmed) {
      setResults(null)
      setLoading(false)
      return
    }
    const controller = new AbortController()
    setLoading(true)
    const timer = setTimeout(() => {
      search(trimmed, controller.signal)
        .then((found) => {
          if (controller.signal.aborted) return
          setResults(found)
          setLoading(false)
        })
        .catch(() => {
          if (controller.signal.aborted) return
          setResults([])
          setLoading(false)
        })
    }, debounceMs)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query, open, debounceMs])

  const shown = results ?? options
  const current =
    options.find((option) => option.value === value) ??
    (selected && selected.value === value ? selected : null)

  const change = (next: boolean) => {
    setOpen(next)
    if (!next) setQuery('')
  }
  const choose = (option: EntityOption | null) => {
    // A pick is an edit: tell the form around the trigger, as a field would,
    // so its unsaved-changes guard sees it.
    if ((option?.value ?? '') !== value)
      anchor.current?.dispatchEvent(new Event('input', { bubbles: true }))
    onValueChange(option?.value ?? '', option)
    change(false)
  }

  return (
    <>
      <button
        ref={anchor}
        id={id}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? listId : undefined}
        aria-label={ariaLabel}
        aria-invalid={ariaInvalid}
        data-slot="entity-select-trigger"
        data-entity-kind={kind}
        data-size={size}
        data-placeholder={current ? undefined : ''}
        disabled={disabled}
        onClick={() => change(!open)}
        className={cn(TRIGGER_CLASS, className)}
      >
        {current ? (
          <OptionLabel name={current.name} className="flex-1" />
        ) : (
          <span className="text-fg-faint truncate">{placeholder}</span>
        )}
        <ChevronDownIcon aria-hidden="true" className="text-fg-muted" />
      </button>
      {required ? (
        // A hidden input is never validated, so this one is only out of sight.
        // It follows the trigger, so a wrapping label still names the trigger.
        <input
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          name={name}
          value={value}
          required
          onChange={() => {}}
          onFocus={() => anchor.current?.focus()}
        />
      ) : name ? (
        <input type="hidden" name={name} value={value} />
      ) : null}
      {/* The search box is not one of the form's fields. */}
      <div
        className="contents"
        onInput={(event) => event.stopPropagation()}
        onChange={(event) => event.stopPropagation()}
      >
        <Overlay
          id={`entity-select.${overlayId}`}
          intent="picker"
          title={title ?? placeholder}
          open={open}
          onOpenChange={change}
          anchor={anchor}
        >
          <Command shouldFilter={!onSearch} className="p-2">
            <CommandInput
              value={query}
              onValueChange={setQuery}
              placeholder={searchPlaceholder}
            />
            <CommandList id={listId}>
              {loading ? (
                <div
                  role="status"
                  className="text-fg-muted flex items-center justify-center gap-2 py-6"
                >
                  <Spinner decorative />
                  Searching
                </div>
              ) : (
                <CommandEmpty>{emptyMessage}</CommandEmpty>
              )}
              {!loading
                ? shown.map((option) => (
                    <CommandItem
                      key={option.value}
                      value={option.value}
                      keywords={[option.name, option.secondary ?? '']}
                      disabled={option.disabled}
                      data-checked={option.value === value}
                      onSelect={() => choose(option)}
                      className="h-auto min-h-10 py-1.5"
                    >
                      <OptionLabel
                        name={option.name}
                        secondary={option.secondary}
                        className="flex-1"
                      />
                    </CommandItem>
                  ))
                : null}
              {clearLabel && value && !loading ? (
                <CommandItem
                  value="__clear__"
                  keywords={[clearLabel]}
                  onSelect={() => choose(null)}
                  className="text-fg-muted"
                >
                  {clearLabel}
                </CommandItem>
              ) : null}
            </CommandList>
          </Command>
        </Overlay>
      </div>
    </>
  )
}
