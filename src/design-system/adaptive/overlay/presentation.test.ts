import { describe, expect, it } from 'vitest'

import {
  OVERLAY_PRESENTATION,
  isModalPresentation,
  resolveDetents,
  resolvePresentation,
} from './presentation'

describe('resolvePresentation', () => {
  it('follows the D04 table', () => {
    expect(OVERLAY_PRESENTATION).toEqual({
      menu: { compact: 'popover', medium: 'popover', expanded: 'popover' },
      confirm: { compact: 'dialog', medium: 'dialog', expanded: 'dialog' },
      'quick-edit': { compact: 'dialog', medium: 'dialog', expanded: 'dialog' },
      form: { compact: 'fullscreen', medium: 'dialog', expanded: 'dialog' },
      inspector: { compact: 'sheet', medium: 'sheet', expanded: 'docked' },
      picker: { compact: 'sheet', medium: 'popover', expanded: 'popover' },
    })
    expect(resolvePresentation('form', 'compact')).toBe('fullscreen')
    expect(resolvePresentation('inspector', 'expanded')).toBe('docked')
  })

  it('lets an override change one size class only', () => {
    const override = { expanded: 'sheet' } as const
    expect(resolvePresentation('inspector', 'expanded', override)).toBe('sheet')
    expect(resolvePresentation('inspector', 'compact', override)).toBe('sheet')
    expect(resolvePresentation('picker', 'medium', override)).toBe('popover')
  })

  it('counts dialogs, sheets and full screens as modal', () => {
    expect(
      (['popover', 'dialog', 'sheet', 'fullscreen', 'docked'] as const).filter(
        isModalPresentation
      )
    ).toEqual(['dialog', 'sheet', 'fullscreen'])
  })

  it('gives inspectors two detents and pickers one', () => {
    expect(resolveDetents('inspector')).toEqual([0.5, 1])
    expect(resolveDetents('picker')).toEqual([1])
    expect(resolveDetents('inspector', [0.6, 1])).toEqual([0.6, 1])
  })
})
