'use client'

import * as React from 'react'
import type { ViewLayout } from '@876/projects/views'

import {
  Calendar,
  ViewColumnsIcon,
  LayoutGrid,
  ListBullet,
  TableIcon,
  ChartBarIcon,
} from '@/components/ui/icons'
import { ResourceViewContext } from '@/components/ui/views/resource-view-context'
import { SegmentedControl } from '@/design-system/data/segmented-control'

const LAYOUTS: Record<ViewLayout, { label: string; Icon: typeof TableIcon }> = {
  table: { label: 'Table', Icon: TableIcon },
  list: { label: 'List', Icon: ListBullet },
  board: { label: 'Board', Icon: ViewColumnsIcon },
  calendar: { label: 'Calendar', Icon: Calendar },
  timeline: { label: 'Timeline', Icon: ChartBarIcon },
  gallery: { label: 'Cards', Icon: LayoutGrid },
}
const ORDER = Object.keys(LAYOUTS)

/**
 * Switches how the page's view draws its rows, when its list has more than
 * one layout. Hidden on phones, where each list has one row design.
 */
export function ViewLayoutSwitcher() {
  const view = React.useContext(ResourceViewContext)
  if (!view || view.resource.layouts.length < 2) return null
  return (
    <SegmentedControl<ViewLayout>
      ariaLabel="Layout"
      className="shrink-0 max-md:hidden"
      value={view.layout}
      onValueChange={view.setLayout}
      options={[...view.resource.layouts]
        .sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b))
        .map((value) => {
          const { label, Icon } = LAYOUTS[value]
          return { value, icon: <Icon />, label: null, ariaLabel: label }
        })}
    />
  )
}
