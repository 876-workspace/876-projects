'use client'

import * as React from 'react'

import { createChromeSlot } from '../shell/chrome-slot'
import type { PageAction } from './types'

export type PhoneActionsEntry = {
  actions: readonly PageAction[]
  /** A small node beside the actions: a ring, a count, a spinner. */
  status?: React.ReactNode
}

const slot = createChromeSlot<PhoneActionsEntry>(
  'PhoneActions',
  (a, b) =>
    a.status === b.status &&
    JSON.stringify(a.actions) === JSON.stringify(b.actions)
)

/**
 * Holds the pages' phone actions for the top bar. Mounted once in `Shell`;
 * `PhoneTopBar` reads it.
 */
export const PhoneActionsRegistry = slot.Provider

/**
 * The actions of the innermost page that declared some: a record tab's own
 * header wins over the record layout's (survey §3, items 9, 17, 18).
 */
export function usePhoneActions(): PhoneActionsEntry | null {
  const declarations = slot.useDeclarations()
  return declarations[declarations.length - 1] ?? null
}

/**
 * Hands a page's actions to the phone top bar while the caller is mounted;
 * `null` publishes nothing. `anchor` is an element the caller renders where
 * it stands in the page, so the innermost declaration wins. Without a
 * registry it does nothing.
 */
export function usePublishPhoneActions(
  actions: readonly PageAction[] | null,
  options: {
    status?: React.ReactNode
    anchor: React.RefObject<Element | null>
  }
) {
  slot.useDeclare(
    actions ? { actions, status: options.status } : null,
    options.anchor
  )
}

/**
 * A hidden element that marks where a page's actions are declared. Not a
 * layout reserve: the top bar's configuration reserves its row.
 */
export const PhoneActionsAnchor = React.forwardRef<HTMLSpanElement>(
  function PhoneActionsAnchor(_props, ref) {
    return (
      <span
        ref={ref}
        hidden
        aria-hidden="true"
        data-slot="page-actions-anchor"
      />
    )
  }
)
