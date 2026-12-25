'use client'

import * as React from 'react'

import { createChromeSlot } from '../shell/chrome-slot'
import type { PageAction } from './types'

export type PhoneActionsEntry = {
  actions: readonly PageAction[]
  /** A small node beside the actions: a ring, a count, a spinner. */
  status?: React.ReactNode
}

/**
 * Compares actions by their data. Icons and other React nodes are compared by
 * type and key only: a rendered element holds its owner fibre, which is
 * circular, so it cannot be serialized.
 */
const actionsKey = (actions: readonly PageAction[]) =>
  JSON.stringify(actions, (_key, value: unknown) =>
    React.isValidElement(value)
      ? `<${typeof value.type === 'string' ? value.type : ((value.type as { displayName?: string; name?: string }).displayName ?? (value.type as { name?: string }).name ?? 'element')}:${value.key ?? ''}>`
      : value
  )

const slot = createChromeSlot<PhoneActionsEntry>(
  'PhoneActions',
  (a, b) =>
    a.status === b.status && actionsKey(a.actions) === actionsKey(b.actions)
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
