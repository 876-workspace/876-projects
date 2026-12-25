import { describe, expect, it } from 'vitest'

import { planWidgetConversion, type WidgetRow } from '../convert-widgets.js'

const widget = (
  id: string,
  position: number,
  userId: string | null = null
): WidgetRow => ({
  id,
  organizationId: 'org_1',
  userId,
  kind: 'record-count',
  moduleId: 'mod_1',
  config: {},
  position,
  createdAt: 1,
})

const widgetIds = (tiles: { id: string }[]) =>
  tiles.flatMap((tile) => (tile.id.startsWith('widget-') ? [tile.id] : []))

describe('module widget conversion', () => {
  const rows = [widget('b', 2), widget('mine', 1, 'user_1'), widget('a', 0)]

  it('puts shared widgets in the default and keeps each person’s order', () => {
    const plan = planWidgetConversion(rows, [])

    expect(
      plan.writes.map((write) => [write.scopeType, widgetIds(write.tiles)])
    ).toEqual([
      ['organization', ['widget-a', 'widget-b']],
      ['user', ['widget-a', 'widget-mine', 'widget-b']],
    ])
  })

  it('writes nothing over layouts that already exist', () => {
    const first = planWidgetConversion(rows, [])

    const second = planWidgetConversion(rows, first.writes)

    expect(second.writes).toEqual([])
    expect(second.skipped).toHaveLength(3)
  })
})
