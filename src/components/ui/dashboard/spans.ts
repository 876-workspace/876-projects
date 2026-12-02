import type { TileSize } from '@/lib/dashboards/layout'

// Literal class strings so Tailwind's scanner sees every one of them. Below md
// everything is one column; md has two; lg has the full six.
export const TILE_SPAN_CLASSES: Record<TileSize, string> = {
  kpi: 'col-span-1 row-span-1 md:col-span-1 lg:col-span-2',
  card: 'col-span-1 row-span-2 md:col-span-1 lg:col-span-2',
  half: 'col-span-1 row-span-2 md:col-span-1 lg:col-span-3',
  wide: 'col-span-1 row-span-2 md:col-span-2 lg:col-span-4',
  banner: 'col-span-1 row-span-2 md:col-span-2 lg:col-span-6 lg:row-span-1',
  full: 'col-span-1 row-span-2 md:col-span-2 lg:col-span-6',
}
