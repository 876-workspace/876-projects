'use client'

import {
  INSIGHT_SIZES,
  type DashboardScope,
  type DashboardTile,
  type InsightPeriod,
  type InsightSize,
  type InsightSpec,
} from '@876/projects/contracts'

import { MoreHorizontalIcon } from '@/components/ui/icons'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/design-system/overlays/dropdown-menu'
import { Button } from '@/design-system/primitives/button'
import { DEFAULT_PERIOD, PERIOD_LABELS, scopeKey } from './data'
import { SCOPE_TYPE_LABELS, type ScopeOptions } from './edit'

const SIZE_LABELS: Record<InsightSize, string> = {
  compact: 'Compact',
  standard: 'Standard',
  wide: 'Wide',
}

type TileMenuSpec = Pick<InsightSpec, 'name' | 'scopes' | 'sizes' | 'periods'>

/** Every scope the insight accepts, as the choices of one radio group. */
function scopeChoices(spec: TileMenuSpec, options: ScopeOptions) {
  return spec.scopes.flatMap<{ scope: DashboardScope; label: string }>(
    (type) =>
      type === 'user' || type === 'organization'
        ? [{ scope: { type }, label: SCOPE_TYPE_LABELS[type] }]
        : options[type].map((option) => ({
            scope: { type, id: option.value },
            label: `${SCOPE_TYPE_LABELS[type]}: ${option.label}`,
          }))
  )
}

export function TileMenu({
  tile,
  spec,
  options,
  first,
  last,
  onSize,
  onScope,
  onPeriod,
  onMove,
  onRemove,
}: {
  tile: DashboardTile
  spec: TileMenuSpec
  options: ScopeOptions
  first: boolean
  last: boolean
  onSize: (size: InsightSize) => void
  onScope: (scope: DashboardScope) => void
  onPeriod: (period: InsightPeriod) => void
  onMove: (step: -1 | 1) => void
  onRemove: () => void
}) {
  const scopes = scopeChoices(spec, options)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            className="min-h-11 min-w-11"
            aria-label={`Edit ${spec.name}`}
          />
        }
      >
        <MoreHorizontalIcon className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>Size</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuRadioGroup
              value={tile.size}
              onValueChange={(value) => onSize(value as InsightSize)}
            >
              {INSIGHT_SIZES.filter((size) => spec.sizes.includes(size)).map(
                (size) => (
                  <DropdownMenuRadioItem key={size} value={size}>
                    {SIZE_LABELS[size]}
                  </DropdownMenuRadioItem>
                )
              )}
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        {scopes.length > 1 ? (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>Scope</DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="max-h-80 overflow-y-auto">
              <DropdownMenuRadioGroup
                value={scopeKey(tile.scope)}
                onValueChange={(value) => {
                  const choice = scopes.find(
                    (entry) => scopeKey(entry.scope) === value
                  )
                  if (choice) onScope(choice.scope)
                }}
              >
                {scopes.map((entry) => (
                  <DropdownMenuRadioItem
                    key={scopeKey(entry.scope)}
                    value={scopeKey(entry.scope)}
                  >
                    {entry.label}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        ) : null}
        {spec.periods ? (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>Period</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuRadioGroup
                value={tile.period ?? DEFAULT_PERIOD}
                onValueChange={(value) => onPeriod(value as InsightPeriod)}
              >
                {spec.periods.map((period) => (
                  <DropdownMenuRadioItem key={period} value={period}>
                    {PERIOD_LABELS[period]}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={first} onClick={() => onMove(-1)}>
          Move up
        </DropdownMenuItem>
        <DropdownMenuItem disabled={last} onClick={() => onMove(1)}>
          Move down
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onClick={onRemove}>
          Remove
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
