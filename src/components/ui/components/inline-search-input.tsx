'use client'

import type { ChangeEvent, KeyboardEvent } from 'react'

import { SearchIcon } from '../icons.js'
import { cn } from '../lib/utils.js'
import { Input } from './input.js'

export type InlineSearchInputProps = {
  id?: string
  value: string
  onChange: (value: string) => void
  /** Called when Enter is pressed, for callers that want an immediate submit. */
  onEnter?: () => void
  placeholder?: string
  ariaLabel?: string
  name?: string
  className?: string
}

/**
 * A single search field styled like Console's inline search: raised white
 * surface on desktop, soft secondary fill on phone, leading icon, no separate
 * Search button.
 */
export function InlineSearchInput({
  id,
  value,
  onChange,
  onEnter,
  placeholder = 'Search…',
  ariaLabel,
  name,
  className,
}: InlineSearchInputProps) {
  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    onChange(event.target.value)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') onEnter?.()
  }

  return (
    <div
      className={cn(
        'ds-search relative flex w-full items-center',
        className
      )}
    >
      <SearchIcon
        aria-hidden="true"
        className="text-fg-muted pointer-events-none absolute left-3 size-4"
      />
      <Input
        id={id}
        name={name}
        value={value}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        aria-label={ariaLabel ?? placeholder}
        className="border-line-strong bg-raised rounded-control h-control text-body w-full pl-9 shadow-none max-sm:border-transparent"
      />
    </div>
  )
}

/**
 * The {@link InlineSearchInput} shape, inert, for a `loading.tsx` or a
 * Suspense fallback.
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
      className={cn(
        'ds-search relative flex w-full items-center',
        className
      )}
      aria-busy="true"
    >
      <SearchIcon
        aria-hidden="true"
        className="text-fg-muted pointer-events-none absolute left-3 size-4"
      />
      <Input
        placeholder={placeholder}
        readOnly
        disabled
        tabIndex={-1}
        aria-hidden="true"
        className="border-line-strong bg-raised rounded-control h-control text-body w-full pl-9 shadow-none max-sm:border-transparent"
      />
    </div>
  )
}
