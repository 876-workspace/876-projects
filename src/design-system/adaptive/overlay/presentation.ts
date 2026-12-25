import type { SizeClass } from '../environment/types'
import type { OverlayIntent, OverlayPresentation } from './types'

/** D04: the presentation of each intent at each size class. */
export const OVERLAY_PRESENTATION: Record<
  OverlayIntent,
  Record<SizeClass, OverlayPresentation>
> = {
  menu: { compact: 'popover', medium: 'popover', expanded: 'popover' },
  confirm: { compact: 'dialog', medium: 'dialog', expanded: 'dialog' },
  'quick-edit': { compact: 'dialog', medium: 'dialog', expanded: 'dialog' },
  form: { compact: 'fullscreen', medium: 'dialog', expanded: 'dialog' },
  inspector: { compact: 'sheet', medium: 'sheet', expanded: 'docked' },
  picker: { compact: 'sheet', medium: 'popover', expanded: 'popover' },
}

export function resolvePresentation(
  intent: OverlayIntent,
  size: SizeClass,
  override?: Partial<Record<SizeClass, OverlayPresentation>>
): OverlayPresentation {
  return override?.[size] ?? OVERLAY_PRESENTATION[intent][size]
}

/** Presentations that block the page: focus trap, scroll lock, one deep (O6). */
export function isModalPresentation(presentation: OverlayPresentation) {
  return (
    presentation === 'dialog' ||
    presentation === 'sheet' ||
    presentation === 'fullscreen'
  )
}

/**
 * The phone's two sheet detents: opens at about 62% of the screen, drags up to
 * 92%. The account and More sheets use them.
 */
export const PHONE_SHEET_DETENTS = [0.62, 0.92] as const

const DEFAULT_DETENTS: Partial<Record<OverlayIntent, readonly number[]>> = {
  inspector: [0.5, 1],
  picker: [1],
}

export function resolveDetents(
  intent: OverlayIntent,
  detents?: readonly number[]
): readonly number[] {
  return detents ?? DEFAULT_DETENTS[intent] ?? [1]
}
