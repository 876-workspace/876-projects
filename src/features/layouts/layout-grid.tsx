'use client'

import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import { useRouter } from 'next/navigation'
import {
  CURRENT_PROJECT_ID,
  defaultLayout,
  INSIGHT_CATEGORIES,
  LAYOUT_SECTIONS,
  LAYOUT_TILE_LIMIT,
  layoutSection,
  MODULE_WIDGET_KEY,
  MODULE_WIDGET_KINDS,
  type LayoutSurface,
  type LayoutTarget,
  type LayoutTile,
  type ModuleWidgetKind,
} from '@876/projects/contracts'

import { GripVertical } from '@/components/ui/icons'
import { Callout } from '@/design-system/data/callout'
import { InsightGrid, InsightTile } from '@/design-system/insights'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button } from '@/design-system/primitives/button'
import { insightDefinition } from '@/features/insights/catalog'
import {
  CatalogSheet,
  insightEntries,
  type CatalogEntry,
} from '@/features/insights/catalog-sheet'
import {
  addTile,
  moveTile,
  moveTileTo,
  removeTile,
  resizeTile,
  setTilePeriod,
  setTileScope,
  type ScopeOptions,
} from '@/features/insights/edit'
import { TileMenu } from '@/features/insights/tile-menu'
import { reportRequest } from '@/features/reports/saved/request'
import { cn } from '@/lib/utils'

import { slotKey } from './slot-key'

/** What editing needs beyond the tiles. */
export type LayoutEditorOptions = {
  /** Tile keys the service says this viewer may add. */
  available: readonly string[]
  canSetOrganizationDefault: boolean
  scopes: ScopeOptions
  /** Custom modules this viewer can open. */
  widgetModules: readonly { id: string; name: string }[]
}

const WIDGET_LABELS: Record<ModuleWidgetKind, string> = {
  'record-count': 'count',
  'status-breakdown': 'by status',
  'recent-records': 'recent records',
}

const CATEGORIES = [
  { key: 'sections', label: 'This page' },
  { key: 'widgets', label: 'Custom modules' },
  ...INSIGHT_CATEGORIES,
]

/** Columns of twelve on a wide screen; one column below that. */
function spanClass(tile: LayoutTile) {
  if (tile.size === 'wide') return 'lg:col-span-12'
  if (tile.widget) return 'lg:col-span-6'
  if (layoutSection(tile.insightKey))
    return tile.size === 'standard' ? 'lg:col-span-7' : 'lg:col-span-5'
  return tile.size === 'standard' ? 'lg:col-span-6' : 'lg:col-span-3'
}

function tileName(
  tile: LayoutTile,
  modules: LayoutEditorOptions['widgetModules']
) {
  if (tile.widget) {
    const owner = modules.find((entry) => entry.id === tile.widget!.moduleId)
    return (
      tile.widget.title ??
      `${owner?.name ?? 'Records'} ${WIDGET_LABELS[tile.widget.kind]}`
    )
  }
  return (
    layoutSection(tile.insightKey)?.name ??
    insightDefinition(tile.insightKey)?.name ??
    tile.insightKey
  )
}

/** The sections, widgets and insights this viewer may still add. */
function catalogEntries(
  surface: LayoutSurface,
  tiles: readonly LayoutTile[],
  editor: LayoutEditorOptions
): CatalogEntry[] {
  const available = new Set(editor.available)
  const present = new Set(tiles.map((tile) => tile.insightKey))
  const sections = LAYOUT_SECTIONS.filter(
    (spec) =>
      spec.surface === surface &&
      available.has(spec.key) &&
      !present.has(spec.key)
  ).map((spec) => ({
    key: spec.key,
    category: 'sections',
    name: spec.name,
    description: spec.description,
  }))
  const widgets =
    surface === 'home' && available.has(MODULE_WIDGET_KEY)
      ? editor.widgetModules.flatMap((module) =>
          MODULE_WIDGET_KINDS.map((kind) => ({
            key: `widget:${module.id}:${kind}`,
            category: 'widgets',
            name: `${module.name} ${WIDGET_LABELS[kind]}`,
            description: 'A custom module widget.',
          }))
        )
      : []
  // On a project an insight reads that project, so there is nothing to pick.
  const scopes =
    surface === 'home'
      ? editor.scopes
      : {
          ...editor.scopes,
          project: [{ value: CURRENT_PROJECT_ID, label: 'This project' }],
        }
  const insights = insightEntries(scopes).filter((entry) =>
    available.has(entry.key)
  )
  return [...sections, ...widgets, ...insights]
}

function newTile(
  surface: LayoutSurface,
  key: string,
  tiles: readonly LayoutTile[],
  scopes: ScopeOptions
): LayoutTile | null {
  const own = defaultLayout(surface).find((tile) => tile.insightKey === key)
  if (own) return own
  const currentProject = {
    type: 'project' as const,
    id: CURRENT_PROJECT_ID,
  }
  if (key.startsWith('widget:')) {
    const [, moduleId, kind] = key.split(':')
    return {
      id: crypto.randomUUID(),
      insightKey: MODULE_WIDGET_KEY,
      scope: { type: 'organization' },
      size: 'compact',
      widget: { moduleId: moduleId!, kind: kind as ModuleWidgetKind },
    }
  }
  const definition = insightDefinition(key)
  if (!definition) return null
  if (surface === 'project-overview')
    return {
      id: crypto.randomUUID(),
      insightKey: key,
      scope: currentProject,
      size: definition.defaultSize,
    }
  const added = addTile(tiles, definition, scopes, crypto.randomUUID())
  return added.length > tiles.length ? added.at(-1)! : null
}

/** A page's tiles in the saved order, and the editor that changes them. */
export function LayoutGrid({
  surface,
  tiles,
  slots,
  exitHref,
  editor,
}: {
  surface: LayoutSurface
  tiles: readonly LayoutTile[]
  /** Tile content drawn so far, by `slotKey`. */
  slots: Record<string, ReactNode>
  /** Where Save and Cancel go. */
  exitHref: string
  /** Present while the viewer is editing. */
  editor?: LayoutEditorOptions
}) {
  const router = useRouter()
  const editing = editor !== undefined
  const [draft, setDraft] = useState<LayoutTile[] | null>(null)
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const focusHandle = useRef<string | null>(null)
  const container = useRef<HTMLDivElement>(null)
  const shown: readonly LayoutTile[] = (editing ? draft : null) ?? tiles
  const modules = editor?.widgetModules ?? []

  // Reordering moves the focused handle in the DOM, which drops its focus.
  useEffect(() => {
    const id = focusHandle.current
    if (!id) return
    focusHandle.current = null
    container.current
      ?.querySelector<HTMLButtonElement>(`[data-handle="${CSS.escape(id)}"]`)
      ?.focus()
  }, [draft])

  const change = (next: (current: readonly LayoutTile[]) => LayoutTile[]) =>
    setDraft((current) => next(current ?? tiles))

  function announceMove(next: readonly LayoutTile[], id: string) {
    const index = next.findIndex((tile) => tile.id === id)
    if (index < 0) return
    setAnnouncement(
      `${tileName(next[index]!, modules)} is now ${index + 1} of ${next.length}.`
    )
  }

  function step(id: string, direction: -1 | 1) {
    const next = moveTile(shown, id, direction)
    setDraft(next)
    announceMove(next, id)
  }

  function onHandleKey(event: KeyboardEvent, id: string) {
    const direction =
      event.key === 'ArrowUp' || event.key === 'ArrowLeft'
        ? -1
        : event.key === 'ArrowDown' || event.key === 'ArrowRight'
          ? 1
          : null
    if (direction === null) return
    event.preventDefault()
    focusHandle.current = id
    step(id, direction)
  }

  // Pointer events, so one handle works with a mouse, a finger and a pen.
  function startDrag(event: ReactPointerEvent, id: string) {
    if (event.button !== 0) return
    event.preventDefault()
    let over: string | null = null
    const move = (moved: PointerEvent) => {
      const target =
        document
          .elementFromPoint(moved.clientX, moved.clientY)
          ?.closest('[data-tile-id]')
          ?.getAttribute('data-tile-id') ?? null
      // Act on entering a tile, or unequal sizes swap back and forth.
      if (target === over) return
      over = target
      if (!target || target === id) return
      change((current) =>
        moveTileTo(
          current,
          id,
          current.findIndex((tile) => tile.id === target)
        )
      )
    }
    const stop = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
  }

  function leave() {
    setDraft(null)
    setError(null)
    router.replace(exitHref, { scroll: false })
  }

  async function send(method: 'PUT' | 'DELETE', target?: LayoutTarget) {
    // Saving nothing must not turn a follower of the default into an owner.
    if (target === 'personal' && draft === null) return leave()
    setBusy(true)
    setError(null)
    const result = await reportRequest(
      `/api/dashboard-layouts/${surface}`,
      method,
      target ? { tiles: shown, target } : undefined
    )
    setBusy(false)
    if (result.error !== null) return setError(result.error)
    leave()
    router.refresh()
  }

  return (
    <div ref={container} className="flex min-w-0 flex-col gap-4">
      {editing ? (
        <div
          role="toolbar"
          aria-label="Customize this page"
          className="flex flex-wrap items-center justify-end gap-2"
        >
          <Button variant="outline" onClick={() => setAdding(true)}>
            Add tile
          </Button>
          <Button variant="ghost" disabled={busy} onClick={leave}>
            Cancel
          </Button>
          <ActionButton
            variant="ghost"
            busy={busy}
            onClick={() => send('DELETE')}
          >
            Reset to default
          </ActionButton>
          {editor.canSetOrganizationDefault ? (
            <ActionButton
              variant="outline"
              busy={busy}
              onClick={() => send('PUT', 'organization')}
            >
              Save as organization default
            </ActionButton>
          ) : null}
          <ActionButton busy={busy} onClick={() => send('PUT', 'personal')}>
            Save
          </ActionButton>
        </div>
      ) : null}
      {error ? (
        <Callout tone="negative" role="alert" label="Changes were not saved">
          {error}
        </Callout>
      ) : null}
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
      {shown.length === 0 ? (
        <p className="text-small text-fg-muted">This page has no tiles.</p>
      ) : null}
      <InsightGrid className="grid-cols-1 gap-6 sm:grid-cols-1 lg:grid-cols-12">
        {shown.map((tile, index) => {
          const name = tileName(tile, modules)
          const own = layoutSection(tile.insightKey)
          const definition = own
            ? undefined
            : insightDefinition(tile.insightKey)
          const spec = own
            ? { name, sizes: own.sizes, scopes: [] }
            : definition && surface === 'project-overview'
              ? { ...definition, scopes: [] }
              : definition
          const content = slots[slotKey(tile)]
          return (
            <div
              key={tile.id}
              data-slot="layout-tile"
              data-tile-id={tile.id}
              className={cn(
                'flex min-w-0 flex-col gap-2',
                spanClass(tile),
                editing && 'border-line rounded-card border border-dashed p-2'
              )}
            >
              {editing ? (
                <div className="flex min-w-0 items-center gap-2">
                  <button
                    type="button"
                    data-handle={tile.id}
                    aria-label={`Move ${name}. Use the arrow keys.`}
                    className="text-fg-muted focus-visible:outline-info inline-flex min-h-11 min-w-11 cursor-grab touch-none items-center justify-center rounded-sm focus-visible:outline-2"
                    onKeyDown={(event) => onHandleKey(event, tile.id)}
                    onPointerDown={(event) => startDrag(event, tile.id)}
                  >
                    <GripVertical aria-hidden="true" className="size-4" />
                  </button>
                  <span className="text-small text-fg min-w-0 flex-1 truncate font-medium">
                    {name}
                  </span>
                  {spec ? (
                    <TileMenu
                      tile={tile}
                      spec={spec}
                      options={editor.scopes}
                      first={index === 0}
                      last={index === shown.length - 1}
                      onSize={(size) =>
                        change((current) => resizeTile(current, tile.id, size))
                      }
                      onScope={(scope) =>
                        change((current) =>
                          setTileScope(current, tile.id, scope)
                        )
                      }
                      onPeriod={(period) =>
                        change((current) =>
                          setTilePeriod(current, tile.id, period)
                        )
                      }
                      onMove={(direction) => step(tile.id, direction)}
                      onRemove={() =>
                        change((current) => removeTile(current, tile.id))
                      }
                    />
                  ) : null}
                </div>
              ) : null}
              {/* A phone edits a list: the handles and names, no content. */}
              <div
                className={cn('min-w-0 flex-1', editing && 'max-md:hidden')}
                inert={editing}
              >
                {content ?? (
                  <InsightTile
                    title={name}
                    size="standard"
                    state={{ kind: 'empty', message: 'Shows after you save.' }}
                  />
                )}
              </div>
            </div>
          )
        })}
      </InsightGrid>
      {editing ? (
        <CatalogSheet
          open={adding}
          title="Add tile"
          entries={catalogEntries(surface, shown, editor)}
          categories={CATEGORIES}
          full={shown.length >= LAYOUT_TILE_LIMIT}
          onClose={() => setAdding(false)}
          onAdd={(key) => {
            const tile = newTile(surface, key, shown, editor.scopes)
            if (tile) {
              setDraft([...shown, tile])
              setAnnouncement(`${tileName(tile, modules)} was added.`)
            }
            setAdding(false)
          }}
        />
      ) : null}
    </div>
  )
}
