'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { Badge } from '@/design-system/primitives/badge'
import { request } from '@/lib/client/request'

import {
  HEALTH_LABEL,
  STATUS_LABEL,
  initiativeHealthTone,
  initiativeStatusTone,
  type InitiativeHealth,
  type InitiativeStatus,
} from './initiative-display'
import { NativeSelect } from '@/design-system/forms/native-select'
import { ActionButton } from '@/design-system/primitives/action-button'
import { buttonVariants } from '@/design-system/primitives/button'
import { cn } from '@/lib/utils'
import { Callout } from '@/design-system/data/callout'

export type TreeNode = {
  id: string
  name: string
  status: InitiativeStatus
  health: InitiativeHealth
  parentInitiativeId: string | null
  depth: number
}

type Option = { value: string; label: string }

/**
 * Breadcrumbs, the sub-Initiative tree and reparenting. Cycle and depth rules
 * belong to the server; its rejection is shown as it was sent.
 */
export function InitiativeTree({
  current,
  ancestors,
  descendants,
  parentOptions,
  canEdit,
}: {
  current: { id: string; name: string; parentInitiativeId: string | null }
  ancestors: readonly { id: string; name: string }[]
  descendants: readonly TreeNode[]
  parentOptions: readonly Option[]
  canEdit: boolean
}) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [target, setTarget] = useState<{ id: string; parent: string } | null>(
    null
  )

  async function reparent(id: string, parent: string) {
    if (pending) return
    setPending(true)
    setError(null)
    const result = await request(
      `/api/initiatives/${encodeURIComponent(id)}/parent`,
      {
        method: 'POST',
        body: JSON.stringify({ parentInitiativeId: parent || null }),
      }
    )
    setPending(false)
    if (result.error) return setError(result.error.message)
    setTarget(null)
    router.refresh()
  }

  const mover = (id: string, name: string, parent: string | null) =>
    canEdit ? (
      <span className="flex flex-wrap items-center gap-2">
        <NativeSelect
          aria-label={`New parent for ${name}`}
          value={target?.id === id ? target.parent : (parent ?? '')}
          onChange={(event) => setTarget({ id, parent: event.target.value })}
        >
          <option value="">Top level</option>
          {parentOptions
            .filter((option) => option.value !== id)
            .map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
        </NativeSelect>
        <ActionButton
          type="button"
          variant="secondary"
          className="min-h-11"
          busy={pending}
          disabled={target?.id !== id}
          onClick={() => target && void reparent(id, target.parent)}
        >
          Move {name}
        </ActionButton>
      </span>
    ) : null

  return (
    <section aria-label="Sub-initiatives" className="flex flex-col gap-3">
      <nav
        aria-label="Initiative path"
        className="text-caption flex flex-wrap items-center gap-1"
      >
        <Link href="/initiatives" className="text-fg-muted hover:underline">
          Initiatives
        </Link>
        {ancestors.map((ancestor) => (
          <span key={ancestor.id} className="flex items-center gap-1">
            <span aria-hidden="true">/</span>
            <Link
              href={`/initiatives/${ancestor.id}`}
              className="text-fg-muted hover:underline"
            >
              {ancestor.name}
            </Link>
          </span>
        ))}
        <span aria-hidden="true">/</span>
        <span aria-current="page" className="text-fg">
          {current.name}
        </span>
      </nav>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-fg text-small font-semibold">Sub-initiatives</h2>
        {canEdit ? (
          <Link
            href={`/initiatives/new?parent=${encodeURIComponent(current.id)}`}
            className={cn(buttonVariants({ variant: 'secondary' }), 'min-h-11')}
          >
            Add sub-initiative
          </Link>
        ) : null}
      </div>
      {error ? (
        <Callout tone="negative" role="alert" label="Initiative not moved">
          {error}
        </Callout>
      ) : null}
      {descendants.length === 0 ? (
        <p className="text-fg-muted text-small">
          This Initiative has no sub-initiatives.
        </p>
      ) : (
        <ul className="divide-line divide-y">
          {descendants.map((node) => (
            <li
              key={node.id}
              className="flex flex-wrap items-center gap-3 py-2"
              style={{ paddingLeft: `${(node.depth - 1) * 16}px` }}
            >
              <Link
                href={`/initiatives/${node.id}`}
                className="text-fg text-small font-medium hover:underline"
              >
                {node.name}
              </Link>
              <Badge tone={initiativeStatusTone(node.status)}>
                {STATUS_LABEL[node.status]}
              </Badge>
              <Badge tone={initiativeHealthTone(node.health)}>
                {HEALTH_LABEL[node.health]}
              </Badge>
              {mover(node.id, node.name, node.parentInitiativeId)}
            </li>
          ))}
        </ul>
      )}
      {canEdit ? (
        <div className="flex flex-col gap-1">
          <span className="text-fg-muted text-caption">
            Parent of this Initiative
          </span>
          {mover(current.id, current.name, current.parentInitiativeId)}
        </div>
      ) : null}
    </section>
  )
}
