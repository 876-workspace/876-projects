'use client'

import type { ChangeEvent, KeyboardEvent } from 'react'

import { SearchIcon } from '../icons.js'
import { cn } from '../lib/utils.js'
import { Input } from './input.js'

export type InlineSearchInputProps = {
  value: string
  onChange: (value: string) => void
  /** Called when Enter is pressed, for callers that want an immediate submit. */
  onEnter?: () => void
  placeholder?: string
  className?: string
}

/**
 * A single search field styled like the navbar search trigger — same height,
 * rounded shape, leading icon, muted background — but a live input rather
 * than a dialog trigger. For list-page filters that narrow a table by typing
 * directly, with no separate Search button and no popup.
 */
export function InlineSearchInput({
  value,
  onChange,
  onEnter,
  placeholder = 'Search…',
  className,
}: InlineSearchInputProps) {
  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    onChange(event.target.value)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') onEnter?.()
  }

  return (
    <div className={cn('relative flex w-full items-center', className)}>
      <SearchIcon
        aria-hidden="true"
        className="text-muted-foreground pointer-events-none absolute left-2.5 size-4"
      />
      <Input
        value={value}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        className="border-input bg-background h-9 w-full rounded-md pl-8 text-sm shadow-none"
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
      className={cn('relative flex w-full items-center', className)}
      aria-busy="true"
    >
      <SearchIcon
        aria-hidden="true"
        className="text-muted-foreground pointer-events-none absolute left-2.5 size-4"
      />
      <Input
        placeholder={placeholder}
        readOnly
        disabled
        tabIndex={-1}
        aria-hidden="true"
        className="border-input bg-background h-9 w-full rounded-md pl-8 text-sm shadow-none"
      />
    </div>
  )
}
