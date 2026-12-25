'use client'

import Link from 'next/link'

import { MoreHorizontalIcon } from '@/components/ui/icons'
import type { PhoneRowAction } from '@/components/ui/phone-list'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/design-system/overlays/dropdown-menu'
import { Button } from '@/design-system/primitives/button'

import type { ListRowAction } from './list-types'

/** What can be done with one row of a table. */
export function ListRowMenu({ actions }: { actions: ListRowAction[] }) {
  if (!actions.length) return null
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="ghost" size="icon-sm" aria-label="Row actions" />
        }
      >
        <MoreHorizontalIcon aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {actions.map(({ label, href, onSelect, disabled, destructive }) => (
          <DropdownMenuItem
            key={label}
            disabled={disabled}
            variant={destructive ? 'destructive' : 'default'}
            onClick={onSelect}
            render={href ? <Link href={href} /> : undefined}
          >
            {label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** The same actions in a phone row's sheet. */
export const phoneRowActions = (actions: ListRowAction[]): PhoneRowAction[] =>
  actions
    .filter((action) => !action.disabled)
    .map(({ label, href, onSelect, destructive }) => ({
      label,
      href,
      onSelect,
      tone: destructive ? 'destructive' : 'default',
    }))
