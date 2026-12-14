'use client'

import { recordDisplayName } from '@/lib/records/display-name'
import type { Layout } from '@876/projects/contracts'
import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { layoutsClient } from '@/lib/client'
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { Callout } from '@/design-system/data/callout'
import { Button, buttonVariants } from '@/design-system/primitives/button'
import Link from 'next/link'

const ENTITY_ORDER = ['project', 'goal', 'work-item'] as const

function entityTitle(entity: string) {
  if (entity === 'work-item') return 'Work items'
  return `${entity[0]?.toUpperCase()}${entity.slice(1)}s`
}

export function LayoutsSettings({
  layouts,
  typeNames,
}: {
  layouts: readonly Layout[]
  typeNames: Record<string, string>
}) {
  const router = useRouter()
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [error, setError] = useState<ClientAppError | null>(null)

  async function makeDefault(id: string) {
    setPendingId(id)
    setError(null)
    const result = await layoutsClient.makeDefault(id)
    setPendingId(null)
    if (result.error) setError(result.error)
    else router.refresh()
  }

  async function remove(id: string) {
    setPendingId(id)
    setError(null)
    const result = await layoutsClient.delete(id)
    setPendingId(null)
    if (result.error) setError(result.error)
    else router.refresh()
  }

  const grouped = new Map<string, Layout[]>()
  for (const layout of layouts) {
    const key = `${layout.entity}::${layout.workItemTypeId ?? ''}`
    const list = grouped.get(key) ?? []
    list.push(layout)
    grouped.set(key, list)
  }
  const groupKeys = [...grouped.keys()].sort((a, b) => {
    const [entityA] = a.split('::')
    const [entityB] = b.split('::')
    return (
      ENTITY_ORDER.indexOf(entityA as (typeof ENTITY_ORDER)[number]) -
      ENTITY_ORDER.indexOf(entityB as (typeof ENTITY_ORDER)[number])
    )
  })

  return (
    <div className="flex flex-col gap-6">
      {error ? (
        <Callout tone="negative" role="alert" label="Layouts not saved">
          {error.message}
        </Callout>
      ) : null}

      <div className="flex justify-end">
        <Link
          href={'/settings/layouts/new'}
          className={buttonVariants({ size: 'sm' })}
        >
          New layout
        </Link>
      </div>

      {groupKeys.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Layouts</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-fg-muted text-small py-12 text-center">
              No layouts yet. Create one to control which fields forms show.
            </p>
          </CardContent>
        </Card>
      ) : null}

      {groupKeys.map((groupKey) => {
        const [entity, typeId] = groupKey.split('::')
        const items = grouped.get(groupKey) ?? []
        return (
          <Card key={groupKey}>
            <CardHeader>
              <CardTitle>{`${entityTitle(entity ?? '')}${typeId ? ` · ${recordDisplayName(typeNames[typeId], 'Type unavailable', typeId)}` : ''}`}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="divide-line divide-y">
                {items.map((layout) => (
                  <div
                    key={layout.id}
                    className="flex items-center justify-between gap-4 py-3"
                  >
                    <div className="min-w-0">
                      <p className="text-fg text-small font-medium">
                        {layout.name}
                        {layout.isDefault ? (
                          <span className="text-fg-muted text-caption ml-2">
                            Default
                          </span>
                        ) : null}
                      </p>
                      <p className="text-fg-muted text-caption mt-0.5">
                        {layout.sections.length} section
                        {layout.sections.length === 1 ? '' : 's'} · v
                        {layout.version}
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      {layout.id && !layout.isDefault ? (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={pendingId === layout.id}
                          onClick={() => makeDefault(layout.id as string)}
                        >
                          Make default
                        </Button>
                      ) : null}
                      {layout.id ? (
                        <Link
                          href={`/settings/layouts/${encodeURIComponent(layout.id)}/edit`}
                          className={buttonVariants({
                            variant: 'secondary',
                            size: 'sm',
                          })}
                        >
                          Edit
                        </Link>
                      ) : null}
                      {layout.id ? (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={pendingId === layout.id}
                          onClick={() => remove(layout.id as string)}
                        >
                          Remove
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
            <CardFooter className="text-fg-muted text-caption">
              {`${items.length} layouts in this view`}
            </CardFooter>
          </Card>
        )
      })}
    </div>
  )
}
