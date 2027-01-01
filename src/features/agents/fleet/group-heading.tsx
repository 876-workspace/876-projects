import type { ReactNode } from 'react'

import { Server } from '@/components/ui/icons'
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from '@/design-system/primitives/avatar'
import type { MachineGroup } from './group-by-machine'

/** Where a group of cards runs: "876 Projects · hz-main". */
export function GroupPlace({
  project,
  machine,
}: {
  project: string | null
  machine: Pick<MachineGroup, 'id' | 'label' | 'state'>
}) {
  // A machine the fleet does not list has only a raw id, so it is left out.
  const showMachine = machine.id !== null && machine.state !== null
  if (!project && !showMachine) return null
  return (
    <span className="text-fg-muted flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-[13px] leading-5 font-normal">
      {project ? (
        <span
          data-testid="group-project"
          className="min-w-0 [overflow-wrap:anywhere]"
        >
          {project}
        </span>
      ) : null}
      {showMachine ? (
        <span
          data-testid="group-machine"
          className="inline-flex min-w-0 items-center gap-1.5"
        >
          <Server aria-hidden className="size-3.5 shrink-0" />
          <span className="sr-only">Machine: </span>
          <span className="min-w-0 truncate">{machine.label}</span>
          {machine.state && machine.state !== 'Online' ? (
            <span className="text-warn-fg">{machine.state}</span>
          ) : null}
        </span>
      ) : null}
    </span>
  )
}

function initials(name: string): string {
  const words = name.trim().split(/\s+/)
  const last = words.length > 1 ? words.at(-1)! : ''
  return `${words[0]?.[0] ?? ''}${last[0] ?? ''}`.toUpperCase()
}

/**
 * One line over a person's cards: who, where when there is only one place, and
 * how many agents are running.
 */
export function UserGroupHeading({
  label,
  avatar = null,
  running,
  stalled,
  children,
}: {
  label: string
  avatar?: string | null
  running: number
  stalled: number
  /** The place, when every card shares it. */
  children?: ReactNode
}) {
  return (
    <div
      data-testid="user-heading"
      className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1"
    >
      <h2 className="text-fg flex min-w-0 items-center gap-2 text-base leading-6 font-semibold">
        <Avatar size="sm" aria-hidden>
          {avatar ? <AvatarImage src={avatar} alt="" /> : null}
          <AvatarFallback>{initials(label)}</AvatarFallback>
        </Avatar>
        {label}
      </h2>
      {children}
      <p
        data-testid="group-counts"
        className="text-fg-muted flex items-center gap-x-3 text-[13px] leading-5 tabular-nums sm:ms-auto"
      >
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden
            className={
              running
                ? 'bg-good size-2 rounded-full'
                : 'bg-fg-muted size-2 rounded-full'
            }
          />
          {running} running
        </span>
        {stalled ? (
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="bg-warn size-2 rounded-full" />
            {stalled} stalled
          </span>
        ) : null}
      </p>
    </div>
  )
}
