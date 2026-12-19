import type { ReactElement, SVGProps } from 'react'

/** An SVG element is safe to pass from a server component to client action chrome. */
export type ActionIcon = ReactElement<SVGProps<SVGSVGElement>>

export type JsonValue =
  string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue }

export type ActionPlacement = 'primary' | 'secondary' | 'overflow'

type PageActionBase = {
  /** Stable id, such as `users.add` or `apps.sync`. */
  id: string
  label: string
  icon?: ActionIcon
  placement: ActionPlacement
  tone?: 'default' | 'destructive'
  disabled?: boolean
  /** Tooltip on desktop buttons, second line in menus. */
  disabledReason?: string
  /**
   * Overflow items render in groups, in first-seen order, with a hairline
   * between groups.
   */
  group?: string
}

/**
 * A page action as data (D05). Server code builds the array after its
 * permission checks; `PageHeader.Actions` places it for the size class.
 * Hiding an action is not authorization: endpoints keep their own checks.
 */
export type PageAction = PageActionBase &
  (
    | { kind: 'link'; href: string }
    | { kind: 'command'; command: string; args?: JsonValue }
    /** Opens the `Overlay` with this id. */
    | { kind: 'overlay'; overlay: string }
  )
