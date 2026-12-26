'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  DASHBOARD_TILE_LIMIT,
  type DashboardTile,
} from '@876/projects/contracts'

import { InsightGrid } from '@/design-system/insights'
import { Callout } from '@/design-system/data/callout'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button } from '@/design-system/primitives/button'
import { reportRequest } from '@/features/reports/saved/request'
import { CatalogSheet, insightEntries } from './catalog-sheet'
import { insightDefinition } from './catalog'
import {
  DEFAULT_PERIOD,
  PERIOD_LABELS,
  tileDataKey,
  type TileData,
} from './data'
import {
  addTile,
  moveTile,
  removeTile,
  resizeTile,
  scopeLabel,
  setTilePeriod,
  setTileScope,
  type ScopeOptions,
} from './edit'
import type { Dashboard } from './model'
import { TileMenu } from './tile-menu'

/** A dashboard's tiles, with an Edit mode when scope choices are given. */
export function DashboardView({
  dashboard,
  data,
  options,
  editable = false,
}: {
  dashboard: Dashboard
  data: Record<string, TileData>
  options: ScopeOptions
  editable?: boolean
}) {
  const router = useRouter()
  const [draft, setDraft] = useState<DashboardTile[] | null>(null)
  // What was just saved, shown until the page brings the new dashboard.
  const [saved, setSaved] = useState<{
    over: DashboardTile[]
    tiles: DashboardTile[]
  } | null>(null)
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const editing = draft !== null
  const tiles =
    draft ?? (saved?.over === dashboard.tiles ? saved.tiles : dashboard.tiles)

  async function done() {
    if (!draft) return
    if (JSON.stringify(draft) === JSON.stringify(dashboard.tiles))
      return setDraft(null)
    setBusy(true)
    setError(null)
    const result = await reportRequest(
      `/api/dashboards/${encodeURIComponent(dashboard.id)}`,
      'PATCH',
      { tiles: draft }
    )
    setBusy(false)
    if (result.error !== null) return setError(result.error)
    setSaved({ over: dashboard.tiles, tiles: draft })
    setDraft(null)
    router.refresh()
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {editable ? (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {editing ? (
            <>
              <Button variant="outline" onClick={() => setAdding(true)}>
                Add insight
              </Button>
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() => {
                  setError(null)
                  setDraft(null)
                }}
              >
                Cancel
              </Button>
              <ActionButton busy={busy} onClick={done}>
                Done
              </ActionButton>
            </>
          ) : (
            <Button variant="outline" onClick={() => setDraft(tiles)}>
              Edit
            </Button>
          )}
        </div>
      ) : null}
      {error ? (
        <Callout tone="negative" role="alert" label="Changes were not saved">
          {error}
        </Callout>
      ) : null}
      {dashboard.invalidParts.length ? (
        <p role="status" className="text-small text-fg-muted">
          Left out because they are no longer available:{' '}
          {dashboard.invalidParts.join(', ')}.
        </p>
      ) : null}
      {tiles.length === 0 ? (
        <p className="text-small text-fg-muted">
          This dashboard has no insights yet.
        </p>
      ) : (
        <InsightGrid>
          {tiles.map((tile, index) => {
            const definition = insightDefinition(tile.insightKey)
            if (!definition) return null
            const Insight = definition.render
            return (
              <Insight
                key={tile.id}
                title={definition.name}
                size={tile.size}
                caption={[
                  scopeLabel(tile.scope, options),
                  definition.periods
                    ? PERIOD_LABELS[tile.period ?? DEFAULT_PERIOD]
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                action={
                  editing ? (
                    <TileMenu
                      tile={tile}
                      spec={definition}
                      options={options}
                      first={index === 0}
                      last={index === tiles.length - 1}
                      onSize={(size) =>
                        setDraft(resizeTile(tiles, tile.id, size))
                      }
                      onScope={(scope) =>
                        setDraft(setTileScope(tiles, tile.id, scope))
                      }
                      onPeriod={(period) =>
                        setDraft(setTilePeriod(tiles, tile.id, period))
                      }
                      onMove={(step) =>
                        setDraft(moveTile(tiles, tile.id, step))
                      }
                      onRemove={() => setDraft(removeTile(tiles, tile.id))}
                    />
                  ) : undefined
                }
                data={data[tileDataKey(tile)]}
              />
            )
          })}
        </InsightGrid>
      )}
      {editing ? (
        <CatalogSheet
          open={adding}
          entries={insightEntries(options)}
          full={tiles.length >= DASHBOARD_TILE_LIMIT}
          onClose={() => setAdding(false)}
          onAdd={(key) => {
            const definition = insightDefinition(key)
            if (definition)
              setDraft(addTile(tiles, definition, options, crypto.randomUUID()))
            setAdding(false)
          }}
        />
      ) : null}
    </div>
  )
}
