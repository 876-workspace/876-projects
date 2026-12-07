'use client'

import * as React from 'react'
import type {
  AiCatalogSearchCapability,
  AiCatalogSearchList,
  AiCatalogSearchResult,
} from '@876/projects/contracts'
import { parseCatalogQuery } from '@876/projects/ai-catalog/search-query'
import { ChevronDown, XIcon } from '@/components/ui/icons'
import { resolveModelLogoKey } from '@876/projects/shared/ai-branding/identity'
import { AiBrandIcon } from '@/ai/branding/react/ai-brand-icon'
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
import { SegmentedControl } from '@/design-system/data/segmented-control'
import { Badge } from '@/design-system/primitives/badge'
import { cn } from '@/lib/utils'
import {
  CAPABILITY_CHIPS,
  isDeprecatedModel,
  isNewModel,
} from './format'

export type ModelPickerValue = {
  modelKey: string
  effort?: string
}

export type ModelPickerProps = {
  value: ModelPickerValue | null
  onChange: (value: ModelPickerValue | null) => void
  withEffort?: boolean
  placeholder?: string
  name?: string
  id?: string
  disabled?: boolean
  className?: string
}

export function ModelPicker({
  value,
  onChange,
  withEffort = false,
  placeholder = 'Choose a model',
  name,
  id,
  disabled = false,
  className,
}: ModelPickerProps) {
  const [open, setOpen] = React.useState(false)
  const [query, setQuery] = React.useState('')
  const [capabilities, setCapabilities] = React.useState<
    AiCatalogSearchCapability[]
  >([])
  const [results, setResults] = React.useState<AiCatalogSearchResult[]>([])
  const [detectedEffort, setDetectedEffort] = React.useState<string | null>(
    null
  )
  const [loading, setLoading] = React.useState(false)
  const [selectedMeta, setSelectedMeta] =
    React.useState<AiCatalogSearchResult | null>(null)

  const parsedLocal = React.useMemo(() => parseCatalogQuery(query), [query])

  React.useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      setLoading(true)
      try {
        const params = new URLSearchParams()
        if (query.trim()) params.set('q', query.trim())
        for (const cap of capabilities) params.append('capability', cap)
        params.set('limit', '30')
        const response = await fetch(
          `/api/ai-catalog/search?${params.toString()}`,
          {
            credentials: 'same-origin',
            signal: controller.signal,
          }
        )
        if (!response.ok) return
        const payload = (await response.json()) as {
          data?: AiCatalogSearchList | null
        }
        if (payload?.data) {
          setResults(payload.data.data)
          setDetectedEffort(payload.data.effort)
        }
      } catch {
        // Ignore aborts and transient network failures.
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }, 200)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [open, query, capabilities])

  const toggleCapability = (cap: AiCatalogSearchCapability) => {
    setCapabilities((prev) =>
      prev.includes(cap) ? prev.filter((item) => item !== cap) : [...prev, cap]
    )
  }

  const effectiveEffortHint = detectedEffort ?? parsedLocal.effort

  const selectResult = (result: AiCatalogSearchResult) => {
    setSelectedMeta(result)
    const preselectedEffort =
      withEffort && result.efforts.length > 0
        ? effectiveEffortHint && result.efforts.includes(effectiveEffortHint)
          ? effectiveEffortHint
          : value?.modelKey === result.model.key &&
              value.effort &&
              result.efforts.includes(value.effort)
            ? value.effort
            : undefined
        : undefined
    onChange({
      modelKey: result.model.key,
      ...(preselectedEffort ? { effort: preselectedEffort } : {}),
    })
    if (!withEffort || result.efforts.length === 0) {
      setOpen(false)
    }
  }

  const selectFreeText = (rawText: string) => {
    const trimmed = rawText.trim()
    if (!trimmed) return
    setSelectedMeta(null)
    onChange({
      modelKey: trimmed,
      ...(withEffort && effectiveEffortHint
        ? { effort: effectiveEffortHint }
        : {}),
    })
    setOpen(false)
  }

  const usedRecently = results.filter((item) => item.usage30d > 0)
  const otherModels = results.filter((item) => item.usage30d === 0)
  const trimmedQuery = query.trim()
  const hasExactMatch =
    trimmedQuery.length > 0 &&
    results.some(
      (item) =>
        item.model.key.toLowerCase() === trimmedQuery.toLowerCase() ||
        item.model.name.toLowerCase() === trimmedQuery.toLowerCase()
    )

  const activeModelResult =
    selectedMeta && value && selectedMeta.model.key === value.modelKey
      ? selectedMeta
      : value
        ? (results.find((item) => item.model.key === value.modelKey) ?? null)
        : null

  const activeEfforts =
    withEffort && activeModelResult ? activeModelResult.efforts : []

  const triggerLabel = activeModelResult
    ? activeModelResult.model.name
    : value?.modelKey || null

  const renderRow = (item: AiCatalogSearchResult) => {
    const showNew = isNewModel(item.model.releasedAt)
    const showDeprecated = item.deprecated || isDeprecatedModel(item.model)
    const familyLabel =
      item.familyPath.at(-1)?.name ?? item.model.familyName ?? null
    const developerLabel =
      item.model.developerName ?? item.model.developerOrgKey ?? null
    const meta = [developerLabel, familyLabel].filter(Boolean).join(' · ')
    const isSelected = value?.modelKey === item.model.key
    const logoKey =
      resolveModelLogoKey({
        model: item.model.key,
        iconKey: item.model.iconKey?.trim().startsWith('models/')
          ? item.model.iconKey
          : null,
      }) ??
      resolveModelLogoKey({
        model: item.model.name,
        developerLogoKey: item.model.developerLogoKey,
        iconKey: item.model.iconKey,
      })

    return (
      <CommandItem
        key={item.model.key}
        value={item.model.key}
        data-checked={isSelected ? 'true' : undefined}
        onSelect={() => selectResult(item)}
        className="h-auto min-h-10 py-2"
      >
        {logoKey ? (
          <AiBrandIcon iconKey={logoKey} name={item.model.name} size={16} />
        ) : null}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-fg text-small truncate font-medium">
              {item.model.name}
            </span>
            {showNew ? (
              <Badge variant="pill" tone="info">
                New
              </Badge>
            ) : null}
            {showDeprecated ? (
              <Badge variant="pill" tone="warning">
                Deprecated
              </Badge>
            ) : null}
            {item.installed ? (
              <Badge variant="outline" tone="neutral">
                Installed
              </Badge>
            ) : null}
          </div>
          {meta ? (
            <p className="text-fg-muted text-caption truncate">{meta}</p>
          ) : null}
        </div>
      </CommandItem>
    )
  }

  const activeModelLogoKey = activeModelResult
    ? (resolveModelLogoKey({
        model: activeModelResult.model.key,
        iconKey: activeModelResult.model.iconKey?.trim().startsWith('models/')
          ? activeModelResult.model.iconKey
          : null,
      }) ??
      resolveModelLogoKey({
        model: activeModelResult.model.name,
        developerLogoKey: activeModelResult.model.developerLogoKey,
        iconKey: activeModelResult.model.iconKey,
      }))
    : null

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      {name ? (
        <input type="hidden" name={name} value={value?.modelKey ?? ''} />
      ) : null}
      <div className="flex items-center gap-1.5">
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            render={
              <button
                id={id}
                type="button"
                disabled={disabled}
                aria-expanded={open}
                data-slot="model-picker-trigger"
                className="border-line-strong bg-raised text-fg hover:bg-hover focus-visible:border-fg-faint h-control rounded-control flex w-full min-w-0 items-center justify-between gap-2 border px-3 text-left text-sm transition-colors outline-none disabled:cursor-not-allowed disabled:opacity-50"
              />
            }
          >
            <span className="flex min-w-0 flex-1 items-center gap-2">
              {activeModelResult && activeModelLogoKey ? (
                <AiBrandIcon
                  iconKey={activeModelLogoKey}
                  name={activeModelResult.model.name}
                  size={16}
                />
              ) : null}
              <span
                className={cn(
                  'min-w-0 truncate',
                  !triggerLabel && 'text-fg-faint'
                )}
              >
                {triggerLabel ?? placeholder}
              </span>
              {withEffort && value?.effort ? (
                <span className="text-fg-muted shrink-0 text-xs">
                  · {value.effort}
                </span>
              ) : null}
            </span>
            <ChevronDown
              aria-hidden="true"
              className="text-fg-muted size-4 shrink-0"
            />
          </PopoverTrigger>

          <PopoverContent
            align="start"
            className="w-[min(26rem,calc(100vw-2rem))] gap-0 p-0"
          >
            <Command shouldFilter={false} className="p-2.5">
              <CommandInput
                value={query}
                onValueChange={setQuery}
                placeholder="Search models, families, developers…"
              />

              <div
                className="mb-2 flex flex-wrap gap-1.5"
                role="group"
                aria-label="Capability filters"
              >
                {CAPABILITY_CHIPS.map((chip) => {
                  const active = capabilities.includes(chip.key)
                  return (
                    <button
                      key={chip.key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleCapability(chip.key)}
                      className={cn(
                        'rounded-pill border px-2.5 py-0.5 text-xs transition-colors',
                        active
                          ? 'border-info bg-info-soft text-fg font-medium'
                          : 'border-line text-fg-muted hover:text-fg hover:bg-hover'
                      )}
                    >
                      {chip.label}
                    </button>
                  )
                })}
              </div>

              <CommandList>
                {loading && results.length === 0 ? (
                  <p className="text-fg-muted text-caption py-6 text-center">
                    Searching…
                  </p>
                ) : null}

                {usedRecently.length > 0 ? (
                  <CommandGroup heading="Used recently">
                    {usedRecently.map(renderRow)}
                  </CommandGroup>
                ) : null}

                {otherModels.length > 0 ? (
                  <CommandGroup heading="All models">
                    {otherModels.map(renderRow)}
                  </CommandGroup>
                ) : null}

                {!loading && results.length === 0 && !trimmedQuery ? (
                  <CommandEmpty>No models found.</CommandEmpty>
                ) : null}

                {trimmedQuery && !hasExactMatch ? (
                  <CommandGroup heading="Custom model">
                    <CommandItem
                      value={`__raw__:${trimmedQuery}`}
                      onSelect={() => selectFreeText(trimmedQuery)}
                    >
                      <span className="truncate">
                        Use “{trimmedQuery}” (not in catalogue)
                      </span>
                    </CommandItem>
                  </CommandGroup>
                ) : null}
              </CommandList>

              {withEffort && value && activeEfforts.length > 0 ? (
                <div className="border-line mt-2 flex flex-col gap-1.5 border-t pt-2.5">
                  <span className="text-fg-muted text-caption font-medium">
                    Effort
                  </span>
                  <SegmentedControl
                    ariaLabel="Reasoning effort"
                    value={value.effort ?? activeEfforts[0]!}
                    onValueChange={(nextEffort) => {
                      onChange({ modelKey: value.modelKey, effort: nextEffort })
                      setOpen(false)
                    }}
                    options={activeEfforts.map((level) => ({
                      value: level,
                      label: level,
                    }))}
                  />
                </div>
              ) : null}
            </Command>
          </PopoverContent>
        </Popover>

        {value && !disabled ? (
          <button
            type="button"
            aria-label="Clear model"
            onClick={() => {
              setSelectedMeta(null)
              onChange(null)
            }}
            className="border-line text-fg-muted hover:text-fg hover:bg-hover h-control rounded-control inline-flex w-9 shrink-0 items-center justify-center border"
          >
            <XIcon aria-hidden="true" className="size-3.5" />
          </button>
        ) : null}
      </div>

      {withEffort && value && activeEfforts.length > 0 && !open ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-fg-muted text-caption">Effort</span>
          <SegmentedControl
            ariaLabel="Reasoning effort"
            value={value.effort ?? activeEfforts[0]!}
            onValueChange={(nextEffort) =>
              onChange({ modelKey: value.modelKey, effort: nextEffort })
            }
            options={activeEfforts.map((level) => ({
              value: level,
              label: level,
            }))}
          />
        </div>
      ) : null}
    </div>
  )
}
