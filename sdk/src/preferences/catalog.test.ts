import { describe, expect, it } from 'vitest'
import {
  GANTT_HOLIDAYS_KEY,
  HOME_DESTINATION_KEY,
  PREFERENCE_CATALOG,
  ganttHolidayDates,
  homeDestinationSchema,
  modelSelectorSchema,
} from './catalog.js'

describe('PREFERENCE_CATALOG', () => {
  it('validates actual holiday dates and normalizes them for the Gantt response', () => {
    const definition = PREFERENCE_CATALOG.find(
      (item) => item.key === GANTT_HOLIDAYS_KEY
    )!
    expect(definition.scopes).toEqual(['organization', 'project'])
    expect(definition.schema.safeParse('2026-02-29').success).toBe(false)
    expect(definition.schema.safeParse('2026-04-31, 2026-12-25').success).toBe(
      false
    )
    expect(definition.schema.safeParse('2028-02-29').success).toBe(true)
    expect(ganttHolidayDates('2026-12-26, 2026-12-25, 2026-12-26')).toEqual([
      '2026-12-25',
      '2026-12-26',
    ])
    expect(ganttHolidayDates(undefined)).toEqual([])
  })
  it('keys are unique', () => {
    const keys = PREFERENCE_CATALOG.map((d) => d.key)
    const unique = new Set(keys)
    expect(unique.size).toBe(keys.length)
  })

  it('every default parses with its schema', () => {
    for (const def of PREFERENCE_CATALOG) {
      const parsed = def.schema.safeParse(def.default)
      expect(parsed.success, `default for ${def.key} failed validation`).toBe(
        true
      )
    }
  })

  it('every agentVisible definition has agentLabel and display, and display(default) returns a non-empty string', () => {
    for (const def of PREFERENCE_CATALOG) {
      if (def.agentVisible) {
        expect(def.agentLabel, `${def.key} missing agentLabel`).toBeDefined()
        expect(typeof def.agentLabel).toBe('string')
        expect(def.agentLabel!.length).toBeGreaterThan(0)
        expect(def.display, `${def.key} missing display`).toBeDefined()
        expect(typeof def.display).toBe('function')
        const displayed = def.display!(def.default)
        expect(typeof displayed).toBe('string')
        expect(displayed.length).toBeGreaterThan(0)
      }
    }
  })

  it('only accepts a built-in destination or an opaque saved-view id', () => {
    expect(homeDestinationSchema.safeParse('saved:view_1').success).toBe(true)
    expect(
      homeDestinationSchema.safeParse('https://example.test').success
    ).toBe(false)
    expect(homeDestinationSchema.safeParse('saved:../../outside').success).toBe(
      false
    )
    expect(
      PREFERENCE_CATALOG.find(
        (definition) => definition.key === HOME_DESTINATION_KEY
      )
    ).toMatchObject({ scopes: ['user'], default: 'home', agentVisible: false })
  })

  it('modelSelectorSchema rejects {}', () => {
    const parsed = modelSelectorSchema.safeParse({})
    expect(parsed.success).toBe(false)
  })

  it('planning.repoFolder rejects /abs and a/../b', () => {
    const repoFolderDef = PREFERENCE_CATALOG.find(
      (d) => d.key === 'planning.repoFolder'
    )
    expect(repoFolderDef).toBeDefined()
    expect(repoFolderDef!.schema.safeParse('/abs').success).toBe(false)
    expect(repoFolderDef!.schema.safeParse('a/../b').success).toBe(false)
    expect(repoFolderDef!.schema.safeParse('plans').success).toBe(true)
    expect(repoFolderDef!.schema.safeParse('deep/nested/plans').success).toBe(
      true
    )
  })
})
