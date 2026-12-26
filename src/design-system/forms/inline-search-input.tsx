'use client'

import { useRef, type ChangeEvent, type KeyboardEvent } from 'react'

import { cn } from '@/lib/utils'
import { SearchIcon } from '@/components/ui/icons'
import { Input } from './input'
import { useSlashFocus } from './use-slash-focus'

/**
 * One short placeholder at every width, since the long ones get cut off on a
 * phone: "Search users by name, email, or username…" reads "Search users".
 */
function shortPlaceholder(placeholder: string): string {
  const [head = placeholder] = placeholder.split(/\s+(?:by|or|for)\s+|,/)
  const trimmed = head.trim()
  return trimmed.includes(' ') ? trimmed : placeholder
}

/**
 * Phone: a full-width 40 tall filled pill with no border. Desktop keeps the
 * raised bordered field.
 */
const FIELD =
  'pl-10 max-md:rounded-pill max-md:border-transparent max-md:shadow-none'

export type InlineSearchInputProps = {
  id?: string
  name?: string
  value: string
  onChange: (value: string) => void
  /** Called when Enter is pressed, for callers that want an immediate submit. */
  onEnter?: () => void
  /** Called when Escape is pressed, for callers that clear the field. */
  onEscape?: () => void
  placeholder?: string
  ariaLabel?: string
  className?: string
  /** `search` when the field is the page's search. */
  type?: 'text' | 'search'
  /** `/` focuses this field. One field on a page takes it. */
  slashShortcut?: boolean
}

/**
 * A single search field styled as a Console input — 40 tall, raised fill,
 * 16px leading icon — but a live input rather than a dialog trigger. For list-page filters that narrow a table by typing
 * directly, with no separate Search button and no popup.
 */
export function InlineSearchInput({
  id,
  name,
  value,
  onChange,
  onEnter,
  onEscape,
  placeholder = 'Search…',
  ariaLabel,
  className,
  type,
  slashShortcut = false,
}: InlineSearchInputProps) {
  const ref = useRef<HTMLDivElement>(null)
  useSlashFocus(ref, slashShortcut)

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    onChange(event.target.value)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') onEnter?.()
    if (event.key === 'Escape' && onEscape) {
      onEscape()
      event.currentTarget.blur()
    }
  }

  const resolvedPlaceholder = shortPlaceholder(placeholder)

  return (
    <div
      ref={ref}
      data-console-ds=""
      className={cn('ds-search relative flex w-full items-center', className)}
    >
      <SearchIcon
        aria-hidden="true"
        className="text-fg-faint pointer-events-none absolute left-3.5 size-4"
      />
      <Input
        id={id}
        name={name}
        type={type}
        value={value}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        placeholder={resolvedPlaceholder}
        aria-label={ariaLabel ?? resolvedPlaceholder}
        className={FIELD}
      />
    </div>
  )
}

/**
 * The {@link InlineSearchInput} shape, inert, for a `loading.tsx` or a
 * Suspense fallback — same reasoning as `SearchInputPlaceholder` in
 * `./search-input`: a live-looking but unwired input would lose whatever was
 * typed the moment the real control replaces it, so the fallback renders the
 * same box disabled instead. Takes no callbacks, so it can be rendered
 * directly from a Server Component.
 */
export function InlineSearchInputPlaceholder({
  placeholder = 'Search…',
  className,
}: {
  placeholder?: string
  className?: string
}) {
  return (
    <div
      data-console-ds=""
      className={cn('ds-search relative flex w-full items-center', className)}
      aria-busy="true"
    >
      <SearchIcon
        aria-hidden="true"
        className="text-fg-faint pointer-events-none absolute left-3.5 size-4"
      />
      <Input
        placeholder={shortPlaceholder(placeholder)}
        readOnly
        disabled
        tabIndex={-1}
        aria-hidden="true"
        className={FIELD}
      />
    </div>
  )
}
