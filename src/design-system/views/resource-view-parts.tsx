'use client'

import * as React from 'react'
import { useSearchParams } from 'next/navigation'
import { MAX_PINNED_VIEWS } from '@876/projects/preferences'
import {
  parseViewRef,
  resolveSystemView,
  type ResourceViewField,
} from '@876/projects/views'

import { useIsCompact } from '@/design-system/adaptive/environment/use-size-class'
import { useOptionalResourceList } from '@/design-system/adaptive/resource-list/resource-list-context'
import { Button } from '@/design-system/primitives/button'
import { ViewHeading } from '@/design-system/data/view-heading.next'
import { describeFilterTree } from '@/components/ui/views/filter-utils'
import { ResourceViewContext } from '@/components/ui/views/resource-view-context'
import type { ResourceViewController } from '@/components/ui/views/use-resource-view'
import { FilterPanel } from './filter-panel'
import { ManageViews } from './manage-views'
import { PinnedViewTabs } from './pinned-view-tabs'
import { DeleteViewDialog } from './save-view-dialog'
import { ViewHeadingEditor } from './view-heading-editor'
import { ViewSummaryLine } from './view-summary-line'

/** Shares one page's resource view with its toolbar, list and sub-bar. */
export function ResourceViewProvider({
  view,
  children,
}: {
  view: ResourceViewController
  children: React.ReactNode
}) {
  return (
    <ResourceViewContext.Provider value={view}>
      {children}
    </ResourceViewContext.Provider>
  )
}

export function useResourceViewContext(): ResourceViewController {
  const view = React.useContext(ResourceViewContext)
  if (!view)
    throw new Error('useResourceViewContext needs a ResourceViewProvider.')
  return view
}

/**
 * The page title of a list on views. The title opens the view menu; New view
 * and Edit filters on a saved view turn this header into the view's editor.
 */
export function ResourceViewHeading({
  label,
  manageHref,
  savedViewsAvailable = true,
}: {
  label: string
  manageHref?: string
  /** False when saved views cannot be loaded: standard views only. */
  savedViewsAvailable?: boolean
}) {
  const view = useResourceViewContext()
  return (
    <ViewHeadingEditor
      view={view}
      available={savedViewsAvailable}
      title={
        <ViewHeading
          label={label}
          savedViewsAvailable={savedViewsAvailable}
          value={view.activeViewRef}
          defaultRef={`system:${view.resource.defaultView}`}
          standardViews={view.standardViews}
          savedViews={savedViewsAvailable ? view.savedViewItems : []}
          basePath={view.basePath}
          preferenceControl={
            savedViewsAvailable
              ? {
                  value: view.preference,
                  pending: view.preferencesPending,
                  toggleFavourite: view.manage.toggleFavourite,
                  setDefault: view.manage.setDefault,
                  clearDefault: view.manage.clearDefault,
                }
              : undefined
          }
          staleDefaultNotice={view.staleDefaultNotice}
          onDismissStaleDefault={view.dismissStaleDefaultNotice}
          manageHref={savedViewsAvailable ? manageHref : undefined}
          onNewView={savedViewsAvailable ? view.startCreatingView : undefined}
          onEditFilters={() => {
            // A view the person may change opens with its name and sharing.
            if (savedViewsAvailable && view.canEditActiveView)
              view.startEditingView()
            view.openFilterPanel('edit')
          }}
        />
      }
    />
  )
}

/** What the selected standard view filters by, in the summary line's words. */
function standardViewConditions(
  view: Pick<ResourceViewController, 'resource' | 'activeViewRef'>,
  fieldsById: Readonly<Record<string, ResourceViewField>>
) {
  const ref = parseViewRef(view.activeViewRef)
  const standard =
    ref?.kind === 'system'
      ? resolveSystemView(view.resource, ref.id)
      : undefined
  const filter = standard?.definition.filter
  if (!standard || !filter?.conditions.length) return undefined
  return {
    view: standard.label,
    conditions: filter.conditions.map((node) =>
      describeFilterTree({ logic: 'and', conditions: [node] }, fieldsById)
    ),
  }
}

/** Pinned tabs, applied filters, the filter builder and the delete dialog. */
export function ResourceViewSubbar() {
  const view = useResourceViewContext()
  const query = useSearchParams().get('q')?.trim() || undefined
  const fields: readonly ResourceViewField[] = view.resource.fields
  // The names of searched records, so a chip reads "Goal is Launch".
  const fieldsById = React.useMemo(() => {
    const named = { ...view.resource.fieldsById }
    for (const [id, labels] of Object.entries(view.relationLabels)) {
      const field = named[id]
      if (field)
        named[id] = {
          ...field,
          options: Object.entries(labels).map(([value, label]) => ({
            value,
            label,
          })),
        }
    }
    return named
  }, [view.resource.fieldsById, view.relationLabels])
  const active = view.activeSavedView
  const compact = useIsCompact()
  const list = useOptionalResourceList()
  return (
    <>
      <PinnedViewTabs
        tabs={view.pinnedTabs}
        activeRef={view.activeViewRef}
        maxPinned={MAX_PINNED_VIEWS}
        pending={view.preferencesPending}
        standardViews={view.pickerColumns.standard}
        createdByMeViews={view.pickerColumns.createdByMe}
        sharedWithMeViews={view.pickerColumns.sharedWithMe}
        onSelectFromPicker={(ref) => void view.selectFromPinPicker(ref)}
        onUnpin={(ref) => void view.unpinTab(ref)}
        onReorder={(refs) => void view.reorderPinnedTabs(refs)}
        onCreateNewView={view.startCreatingView}
      />
      {compact && list ? null : (
        <ViewSummaryLine
          chipsOnly
          filter={view.activeFilter}
          query={query}
          fieldsById={fieldsById}
          displayChanged={view.displayChanged}
          canEdit={view.canEditActiveView}
          saving={view.pending}
          onChange={view.setFilter}
          onClearQuery={view.clearQuery}
          onOpen={(row) => view.openFilterPanel('edit', row)}
          isModified={view.isModified}
          onClear={() => view.setFilter(undefined, { clearQ: true })}
          onDiscard={view.discardChanges}
          onSave={() => void view.saveActiveView()}
          onSaveAsNew={view.startCreatingView}
        />
      )}
      <FilterPanel
        key={`${view.filterPanelOpen}:${view.filterPanelMode}:${view.activeViewRef}`}
        open={view.filterPanelOpen}
        conditionOnly
        fields={fields}
        filter={view.filterDraft}
        viewConditions={standardViewConditions(view, fieldsById)}
        focusRow={view.filterPanelRow}
        onApply={(next) => {
          view.setFilter(next)
          view.closeFilterPanel()
        }}
        onCancel={view.closeFilterPanel}
      />
      <DeleteViewDialog
        open={view.deleteDialogOpen}
        onOpenChange={view.setDeleteDialogOpen}
        viewName={active?.name ?? ''}
        pending={view.pending}
        onConfirm={() => void view.deleteActiveView()}
      />
    </>
  )
}

/** The list's replacement when a saved view no longer validates. */
export function ViewNeedsRepair() {
  const view = useResourceViewContext()
  const active = view.activeSavedView
  // The link is at fault, not the view: opening the view alone mends it.
  if (view.urlErrors.length)
    return (
      <div
        role="alert"
        className="px-card flex flex-col items-start gap-2 py-8"
      >
        <p className="font-medium">
          {view.urlErrors.some(({ param }) => param === 'filter')
            ? 'This filter is not valid'
            : 'This link is not valid'}
        </p>
        <p className="text-fg-muted text-sm">
          Nothing is listed until it is removed from the address.
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={view.discardChanges}
        >
          {view.urlErrors.some(({ param }) => param === 'filter')
            ? 'Clear filter'
            : 'Open the view'}
        </Button>
      </div>
    )
  return (
    <div role="alert" className="px-card flex flex-col items-start gap-2 py-8">
      <p className="font-medium">This view needs repair</p>
      <p className="text-fg-muted text-sm">
        {active
          ? `The saved view “${active.name}” uses a field or value that is no longer available.`
          : 'This view uses a field or value that is no longer available.'}
      </p>
      {active?.canEdit ? (
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => view.openFilterPanel('edit')}
          >
            Edit
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            onClick={() => view.setDeleteDialogOpen(true)}
          >
            Delete
          </Button>
        </div>
      ) : null}
    </div>
  )
}

/** The body of a list's Manage views page: favourites, default, pins, sharing. */
export function ResourceManageViews({
  savedViewsAvailable = true,
}: {
  savedViewsAvailable?: boolean
}) {
  const view = useResourceViewContext()
  if (!savedViewsAvailable)
    return (
      <p role="status" className="text-fg-muted px-8 py-8 text-sm">
        Saved views are unavailable right now.
      </p>
    )
  return (
    <ManageViews
      resource={view.resource}
      basePath={view.basePath}
      savedViews={view.savedViews}
      preference={view.preference}
      pending={view.pending}
      onToggleFavorite={view.manage.toggleFavourite}
      onSetDefault={view.manage.setDefault}
      onClearDefault={view.manage.clearDefault}
      onTogglePin={view.manage.togglePin}
      onUpdateView={view.manage.updateView}
      onDuplicateView={view.manage.duplicateView}
      onDeleteView={view.manage.deleteView}
    />
  )
}
