import type * as React from 'react'

import type { SizeClass } from '../environment/types'
import type { ActionIcon } from '../actions/types'

/** What the person is doing; the presentation follows from it (D04). */
export type OverlayIntent =
  'menu' | 'confirm' | 'quick-edit' | 'form' | 'inspector' | 'picker'

export type OverlayPresentation =
  'popover' | 'dialog' | 'sheet' | 'fullscreen' | 'docked'

export type OverlaySize = 'sm' | 'md' | 'lg'

/** A button in the grouped capsule at the top right of a sheet's or popover's header. */
export type OverlayHeaderAction = {
  id: string
  label: string
  icon: ActionIcon
  onSelect: () => void
  /** Spins the icon and ignores presses while the action runs. */
  busy?: boolean
  /** For an action that shows or hides something: whether it is shown. */
  pressed?: boolean
}

/**
 * The overlay's main button. Dialogs show it in the footer beside Cancel;
 * full-screen forms show it at the right of the header. With `form` it is a
 * submit button for that form id.
 */
export type OverlaySubmit = {
  label: string
  form?: string
  disabled?: boolean
  pending?: boolean
  /** Pink, for confirmations that delete or end something. */
  destructive?: boolean
  onSelect?: () => void
}

export interface OverlayProps {
  /** Stable id, used by history and the one-deep rule: `users.filters`. */
  id: string
  intent: OverlayIntent
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  /** Read by screen readers; dialogs and confirmations also show it. */
  description?: React.ReactNode
  /** The element a menu or picker grows out of. */
  anchor?: React.RefObject<HTMLElement | null>
  /** Sheet heights as fractions of the viewport; [0.5, 1] for inspectors, [1] for pickers. */
  detents?: readonly number[]
  /**
   * Grouped capsule at the top right of a sheet or a picker's popover
   * (refresh, info). The popover then keeps its header while the body scrolls.
   */
  headerActions?: readonly OverlayHeaderAction[]
  /** Dialog width; `md` also widens a picker's popover. */
  size?: OverlaySize
  /** Main button; see `OverlaySubmit`. */
  submit?: OverlaySubmit
  /** Label of the dismiss button beside `submit`. */
  cancelLabel?: string
  /** Shown in place of the body while content loads (O8). */
  loading?: React.ReactNode
  /** Changes the presentation for a size class. Needs a code comment saying why. */
  presentationOverride?: Partial<Record<SizeClass, OverlayPresentation>>
  /** Extra classes on the docked section, for in-flow placement. */
  dockedClassName?: string
  /** Hide the header row of the docked presentation (the content brings its own). */
  dockedHeader?: boolean
  /**
   * `host` (default): the docked panel renders in the desktop DockHost's
   * right column. `inline`: where the `<Overlay>` stands (the filter builder,
   * which sits under the list's title).
   */
  dockedPlacement?: 'host' | 'inline'
  /** Width of the docked panel in the desktop DockHost, from tokens. */
  dockedWidth?: 'sm' | 'md' | 'lg'
  children?: React.ReactNode
}

/** What every presentation receives. */
export interface PresentationProps extends OverlayProps {
  presentation: OverlayPresentation
  /** Closes the overlay the same way the × does. */
  close: () => void
  /** Where focus returns on close. */
  returnFocus: React.RefObject<HTMLElement | null>
  /** Click-capture handler: closes the overlay before an in-app link navigates (D11). */
  interceptLinks: (event: React.MouseEvent<HTMLElement>) => void
}
