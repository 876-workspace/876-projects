'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useRef, useState, type ReactNode } from 'react'

import { AdjustmentsHorizontalIcon, XMarkIcon } from '@/components/ui/icons'
import { InlineSearchInput } from '@/design-system/forms/inline-search-input'
import { Input } from '@/design-system/forms/input'
import { NativeSelect } from '@/design-system/forms/native-select'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/design-system/overlays/popover'
import { cn } from '@/lib/utils'

import { buildParamsUrl } from './filter-href'

export const TOOLBAR_CONTROL_TRIGGER_CLASS =
  'border-line bg-raised text-fg hover:bg-hover rounded-pill text-small inline-flex h-(--console-control-sm) cursor-pointer items-center justify-center gap-1.5 border px-3.5 font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)'

export function ListMenuButton({
  label,
  icon,
  count,
  ariaLabel,
  align = 'end',
  className,
  contentClassName,
  children,
}: {
  label: string
  icon?: ReactNode
  count?: number
  ariaLabel?: string
  align?: 'start' | 'center' | 'end'
  className?: string
  contentClassName?: string
  children: ReactNode
}) {
  return (
    <Popover>
      <PopoverTrigger
        aria-label={ariaLabel}
        className={cn(TOOLBAR_CONTROL_TRIGGER_CLASS, className)}
      >
        {icon}
        <span>{label}</span>
        {count !== undefined && count > 0 ? (
          <span className="bg-filled text-fg-muted rounded-pill px-1.5 py-0.5 text-[11px] leading-none tabular-nums">
            {count}
          </span>
        ) : null}
      </PopoverTrigger>
      <PopoverContent
        align={align}
        className={cn(
          'max-h-[75svh] w-[min(22rem,calc(100vw-2rem))] overflow-y-auto p-3.5',
          contentClassName
        )}
      >
        {children}
      </PopoverContent>
    </Popover>
  )
}

export function ListFilterMenu({
  activeCount = 0,
  label = 'Filter',
  ariaLabel,
  clearHref,
  onClear,
  contentClassName,
  children,
}: {
  activeCount?: number
  label?: string
  ariaLabel?: string
  clearHref?: string
  onClear?: () => void
  contentClassName?: string
  children: ReactNode
}) {
  return (
    <ListMenuButton
      label={label}
      ariaLabel={ariaLabel}
      count={activeCount}
      icon={
        <AdjustmentsHorizontalIcon
          aria-hidden="true"
          className="text-fg-muted size-3.5 shrink-0"
        />
      }
      contentClassName={contentClassName}
    >
      <div className="flex flex-col gap-3">
        {children}
        {activeCount > 0 && (clearHref || onClear) ? (
          <div className="border-line flex justify-end border-t pt-2.5">
            {clearHref ? (
              <Link
                href={clearHref}
                className="text-fg-muted hover:text-fg text-caption font-medium underline-offset-4 hover:underline"
              >
                Clear filters
              </Link>
            ) : (
              <button
                type="button"
                onClick={onClear}
                className="text-fg-muted hover:text-fg text-caption cursor-pointer font-medium underline-offset-4 hover:underline"
              >
                Clear filters
              </button>
            )}
          </div>
        ) : null}
      </div>
    </ListMenuButton>
  )
}

export function FilterField({
  label,
  htmlFor,
  children,
}: {
  label: string
  htmlFor?: string
  children: ReactNode
}) {
  return (
    <label htmlFor={htmlFor} className="flex flex-col gap-1">
      <span className="text-fg-muted text-caption font-medium">{label}</span>
      {children}
    </label>
  )
}

export type ActiveFilterChip = {
  id: string
  field?: string
  value: string
  removeHref?: string
  onRemove?: () => void
  removeLabel?: string
}

/**
 * Quiet left-aligned active filter chips matching the Console reference
 * (`Field Value ×`), rendered in one row under `ResourceToolbar`.
 */
export function ActiveFilterChips({
  chips,
  clearHref,
  onClearAll,
  className,
}: {
  chips: readonly ActiveFilterChip[]
  clearHref?: string
  onClearAll?: () => void
  className?: string
}) {
  if (chips.length === 0) return null

  return (
    <div
      data-slot="active-filter-chips"
      className={cn('flex flex-wrap items-center gap-1.5', className)}
    >
      {chips.map((chip) => {
        const removeLabel =
          chip.removeLabel ??
          `Remove ${chip.field ? `${chip.field} ` : ''}${chip.value} filter`
        return (
          <span
            key={chip.id}
            data-slot="filter-chip"
            className="border-line bg-raised text-small rounded-pill inline-flex h-(--console-control-sm) w-fit shrink-0 items-center gap-1.5 border pr-1.5 pl-3 whitespace-nowrap"
          >
            {chip.field ? (
              <span className="text-fg-muted">{chip.field}</span>
            ) : null}
            <span className="text-fg font-medium">{chip.value}</span>
            {chip.removeHref ? (
              <Link
                href={chip.removeHref}
                aria-label={removeLabel}
                className="text-fg-muted hover:text-fg hover:bg-hover inline-flex size-5 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)"
              >
                <XMarkIcon className="size-3" aria-hidden="true" />
              </Link>
            ) : chip.onRemove ? (
              <button
                type="button"
                onClick={chip.onRemove}
                aria-label={removeLabel}
                className="text-fg-muted hover:text-fg hover:bg-hover inline-flex size-5 cursor-pointer items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)"
              >
                <XMarkIcon className="size-3" aria-hidden="true" />
              </button>
            ) : null}
          </span>
        )
      })}
      {clearHref ? (
        <Link
          href={clearHref}
          className="text-fg-muted hover:text-fg text-caption ml-1 font-medium underline-offset-4 hover:underline"
        >
          Clear all
        </Link>
      ) : onClearAll ? (
        <button
          type="button"
          onClick={onClearAll}
          className="text-fg-muted hover:text-fg text-caption ml-1 cursor-pointer font-medium underline-offset-4 hover:underline"
        >
          Clear all
        </button>
      ) : null}
    </div>
  )
}

export type UrlFilterSelectOption = {
  value: string
  label: string
}

export type UrlFilterField =
  | {
      kind: 'select'
      paramKey: string
      label: string
      defaultValue?: string
      options: readonly UrlFilterSelectOption[]
    }
  | {
      kind: 'checkbox'
      paramKey: string
      label: string
      trueValue?: string
    }
  | {
      kind: 'date'
      paramKey: string
      label: string
    }
  | {
      kind: 'text'
      paramKey: string
      label: string
      placeholder?: string
    }

export function UrlFilterMenu({
  basePath,
  fields,
  values,
  label = 'Filter',
  retainEmptyOverrides = false,
  children,
}: {
  basePath: string
  fields: readonly UrlFilterField[]
  values?: Readonly<Record<string, string | undefined>>
  retainEmptyOverrides?: boolean
  label?: string
  children?: ReactNode
}) {
  const router = useRouter()
  const searchParams = useSearchParams()

  function currentValue(field: UrlFilterField): string {
    const fromProp = values?.[field.paramKey]
    if (fromProp !== undefined) return fromProp
    const fromUrl = searchParams.get(field.paramKey)
    if (fromUrl !== null) return fromUrl
    if (field.kind === 'select') return field.defaultValue ?? ''
    return ''
  }

  function updateParam(
    paramKey: string,
    nextValue: string,
    defaultValue?: string
  ) {
    const params = new URLSearchParams(searchParams.toString())
    if (!nextValue || nextValue === defaultValue) {
      if (retainEmptyOverrides) params.set(paramKey, '')
      else params.delete(paramKey)
    } else {
      params.set(paramKey, nextValue)
    }
    router.push(buildParamsUrl(basePath, params))
  }

  function clearAll() {
    const params = new URLSearchParams(searchParams.toString())
    for (const field of fields) {
      if (retainEmptyOverrides) params.set(field.paramKey, '')
      else params.delete(field.paramKey)
    }
    router.push(buildParamsUrl(basePath, params))
  }

  const activeCount = fields.reduce((count, field) => {
    const val = currentValue(field)
    if (field.kind === 'select') {
      const def = field.defaultValue ?? ''
      return val && val !== def ? count + 1 : count
    }
    if (field.kind === 'checkbox') {
      const expected = field.trueValue ?? 'true'
      return val === expected ? count + 1 : count
    }
    return val.trim() ? count + 1 : count
  }, 0)

  return (
    <ListFilterMenu
      label={label}
      activeCount={activeCount}
      onClear={activeCount > 0 ? clearAll : undefined}
    >
      {children}
      {fields.map((field) => {
        const val = currentValue(field)
        if (field.kind === 'select') {
          return (
            <FilterField key={field.paramKey} label={field.label}>
              <NativeSelect
                aria-label={field.label}
                value={val}
                onChange={(event) =>
                  updateParam(
                    field.paramKey,
                    event.target.value,
                    field.defaultValue
                  )
                }
                className="w-full"
              >
                {field.options.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </NativeSelect>
            </FilterField>
          )
        }
        if (field.kind === 'checkbox') {
          const trueVal = field.trueValue ?? 'true'
          const checked = val === trueVal
          return (
            <label
              key={field.paramKey}
              className="text-fg text-small flex cursor-pointer items-center gap-2 py-0.5"
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={(event) =>
                  updateParam(
                    field.paramKey,
                    event.target.checked ? trueVal : ''
                  )
                }
                className="accent-primary size-4 rounded"
              />
              <span>{field.label}</span>
            </label>
          )
        }
        if (field.kind === 'date') {
          return (
            <FilterField key={field.paramKey} label={field.label}>
              <Input
                type="date"
                aria-label={field.label}
                value={val}
                onChange={(event) =>
                  updateParam(field.paramKey, event.target.value)
                }
              />
            </FilterField>
          )
        }
        return (
          <FilterField key={field.paramKey} label={field.label}>
            <Input
              aria-label={field.label}
              value={val}
              placeholder={field.placeholder}
              onChange={(event) =>
                updateParam(field.paramKey, event.target.value)
              }
            />
          </FilterField>
        )
      })}
    </ListFilterMenu>
  )
}

/**
 * URL-backed inline search input for `ResourceToolbar`'s `search` slot.
 * Preserves unrelated query params and resets pagination cursors.
 */
export function UrlSearchControl({
  basePath,
  paramKey = 'q',
  initialValue = '',
  placeholder = 'Search…',
  retainEmptyOverride = false,
  className,
}: {
  basePath: string
  paramKey?: string
  initialValue?: string
  placeholder?: string
  retainEmptyOverride?: boolean
  className?: string
}) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [value, setValue] = useState(initialValue)
  const committed = useRef(initialValue.trim())

  function commit(raw: string, replace = false) {
    const next = raw.trim()
    if (next === committed.current) return
    committed.current = next
    const params = new URLSearchParams(searchParams.toString())
    if (next || retainEmptyOverride) params.set(paramKey, next)
    else params.delete(paramKey)
    const href = buildParamsUrl(basePath, params)
    if (replace) router.replace(href)
    else router.push(href)
  }

  useEffect(() => {
    const trimmed = value.trim()
    if (trimmed === committed.current) return
    const timer = setTimeout(() => commit(value, true), 300)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])

  return (
    <InlineSearchInput
      value={value}
      onChange={setValue}
      onEnter={() => commit(value, false)}
      placeholder={placeholder}
      className={cn('w-full md:w-56', className)}
    />
  )
}
