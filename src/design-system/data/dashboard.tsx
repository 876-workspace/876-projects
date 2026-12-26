import * as React from 'react'

import { cn } from '@/lib/utils'
import type {
  ResolvedDashboard,
  TileDefinition,
  TileSize,
} from '@/lib/dashboards/layout'
import { TILE_SPAN_CLASSES } from '@/components/ui/dashboard/spans'

export type DashboardProps = {
  dashboard: ResolvedDashboard
  renderTile: (tile: TileDefinition, size: TileSize) => React.ReactNode
  /** Tile keys in the order a phone shows them. */
  phoneOrder?: readonly string[]
  className?: string
}

/**
 * Notices, then actions, then the tile grid. Renders nothing at all when a
 * layout resolves empty, so a page with no tiles keeps only its own heading.
 */
function Dashboard({
  dashboard,
  renderTile,
  phoneOrder,
  className,
}: DashboardProps) {
  const { notices, actions, grid } = dashboard
  if (notices.length === 0 && actions.length === 0 && grid.length === 0)
    return null

  return (
    <div data-console-ds className={cn('flex flex-col gap-4', className)}>
      {notices.length > 0 && (
        <div className="flex flex-col gap-4">
          {notices.map((tile) => (
            <React.Fragment key={tile.key}>
              {renderTile(tile, tile.defaultSize)}
            </React.Fragment>
          ))}
        </div>
      )}
      {actions.length > 0 && (
        <section aria-label="Needs attention" className="flex flex-col gap-4">
          {actions.map((tile) => (
            <React.Fragment key={tile.key}>
              {renderTile(tile, tile.defaultSize)}
            </React.Fragment>
          ))}
        </section>
      )}
      {grid.length > 0 && (
        <DashboardGrid>
          {grid.map(({ tile, size }) => (
            <DashboardGridItem
              key={tile.key}
              size={size}
              phoneOrder={phoneOrder ? phoneOrder.indexOf(tile.key) : -1}
            >
              {renderTile(tile, size)}
            </DashboardGridItem>
          ))}
        </DashboardGrid>
      )}
    </div>
  )
}

/*
 * Below md the grid is one column and every tile is as tall as its content:
 * each chart draws at a fixed pixel height, so a tile with one bar does not
 * stretch into empty space. From md up each tile keeps its 160px-per-row
 * height as a minimum and a row of tiles shares one height. The banner has no
 * minimum: its row is as tall as its stats.
 */
const PHONE_SIZE_CLASSES: Record<TileSize, string> = {
  kpi: 'max-md:row-span-1 md:min-h-[160px]',
  banner: 'max-md:row-span-1',
  card: 'max-md:row-span-1 md:min-h-[calc(320px+1rem)]',
  half: 'max-md:row-span-1 md:min-h-[calc(320px+1rem)]',
  wide: 'max-md:row-span-1 md:min-h-[calc(320px+1rem)]',
  full: 'max-md:row-span-1 md:min-h-[calc(320px+1rem)]',
}

function DashboardGrid({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-console-ds
      data-slot="dashboard-grid"
      className={cn(
        'grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-6',
        className
      )}
      {...props}
    />
  )
}

function DashboardGridItem({
  size,
  phoneOrder = -1,
  className,
  style,
  ...props
}: {
  size: TileSize
  /** Position on a phone; negative keeps source order. Ignored from md up. */
  phoneOrder?: number
} & React.ComponentProps<'div'>) {
  return (
    <div
      data-console-ds
      data-slot="dashboard-grid-item"
      data-size={size}
      className={cn(
        'min-w-0',
        phoneOrder >= 0 && 'order-(--phone-order) md:order-none',
        TILE_SPAN_CLASSES[size],
        PHONE_SIZE_CLASSES[size],
        className
      )}
      style={
        phoneOrder >= 0
          ? ({ '--phone-order': phoneOrder, ...style } as React.CSSProperties)
          : style
      }
      {...props}
    />
  )
}

export { Dashboard, DashboardGrid, DashboardGridItem }
