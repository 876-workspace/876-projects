'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import {
  AI_LIFECYCLES,
  type AiCatalogDeveloperSummary,
  type AiCatalogFamilySummary,
  type AiCatalogFieldChange,
  type AiCatalogSourceStatus,
  type AiCatalogSyncRun,
  type AiCatalogSyncTriggerResult,
  type AiLifecycle,
  type AiModel,
} from '@876/projects/contracts'
import { ModelPicker } from '@/ai/catalog/model-picker'
import { useDraftGuard } from '@/design-system/adaptive/form/use-draft-guard'
import { Callout } from '@/design-system/data/callout'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { Badge } from '@/design-system/primitives/badge'
import { Button } from '@/design-system/primitives/button'
import { deliveryClient } from '@/lib/client/delivery'
import { CatalogSyncStatus } from '../../_components/catalog-sync-status'
import { Spinner } from '@/components/ui/components/spinner'

function formatChangeValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return 'None'
  if (typeof value === 'number') {
    const date = new Date(value * 1000)
    if (!Number.isNaN(date.getTime()) && value > 1_000_000_000) {
      return date.toISOString().slice(0, 10)
    }
    return String(value)
  }
  return String(value)
}

function ChangeList({ changes }: { changes: readonly AiCatalogFieldChange[] }) {
  if (changes.length === 0) {
    return <p className="text-fg-muted text-xs">No fields changed.</p>
  }
  return (
    <ul className="mt-1 flex flex-col gap-1 text-xs">
      {changes.map((change) => (
        <li key={change.field}>
          <span className="font-medium">{change.field}:</span>{' '}
          <span className="text-fg-muted">
            {formatChangeValue(change.before)}
          </span>{' '}
          to <span className="text-fg">{formatChangeValue(change.after)}</span>
        </li>
      ))}
    </ul>
  )
}

function unixToDateInput(unixSeconds: number | null | undefined): string {
  if (unixSeconds === null || unixSeconds === undefined) return ''
  const date = new Date(unixSeconds * 1000)
  if (Number.isNaN(date.getTime())) return ''
  return date.toISOString().slice(0, 10)
}

function dateInputToUnix(value: string): number | null {
  const trimmed = value.trim()
  if (!trimmed) return null
  const ms = Date.parse(`${trimmed}T00:00:00.000Z`)
  if (Number.isNaN(ms)) return null
  return Math.floor(ms / 1000)
}

function extractReplacementModelKey(metadata: unknown): string {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    return ''
  }
  const value = (metadata as Record<string, unknown>)['replacementModelKey']
  return typeof value === 'string' ? value : ''
}

type FamilyNode = {
  family: AiCatalogFamilySummary
  children: FamilyNode[]
}

function buildFamilyTrees(
  families: readonly AiCatalogFamilySummary[]
): FamilyNode[] {
  const byKey = new Map<string, FamilyNode>()
  for (const family of families) {
    byKey.set(family.key, { family, children: [] })
  }
  const roots: FamilyNode[] = []
  for (const node of byKey.values()) {
    const parentKey = node.family.parentKey
    const parent = parentKey ? byKey.get(parentKey) : undefined
    if (parent && parent !== node) {
      parent.children.push(node)
    } else {
      roots.push(node)
    }
  }
  const sortNodes = (list: FamilyNode[]) => {
    list.sort((a, b) => a.family.name.localeCompare(b.family.name))
    for (const node of list) sortNodes(node.children)
  }
  sortNodes(roots)
  return roots
}

function FamilyTreeRow({
  node,
  depth,
  sameDeveloperFamilies,
  onSaved,
}: {
  node: FamilyNode
  depth: number
  sameDeveloperFamilies: readonly AiCatalogFamilySummary[]
  onSaved: (updated: {
    key: string
    name: string
    parentKey: string | null
    changes: readonly AiCatalogFieldChange[]
  }) => void
}) {
  const { family } = node
  const [name, setName] = React.useState(family.name)
  const [parentKey, setParentKey] = React.useState(family.parentKey ?? '')
  const [confirming, setConfirming] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [lastChanges, setLastChanges] = React.useState<
    readonly AiCatalogFieldChange[] | null
  >(null)

  React.useEffect(() => {
    setName(family.name)
    setParentKey(family.parentKey ?? '')
  }, [family.name, family.parentKey])

  const trimmedName = name.trim()
  const nextParent = parentKey.trim() || null
  const dirty =
    trimmedName !== family.name || nextParent !== (family.parentKey ?? null)
  const unsaved = useDraftGuard(dirty)

  const parentOptions = sameDeveloperFamilies.filter(
    (candidate) => candidate.key !== family.key
  )

  async function save() {
    setSaving(true)
    setError(null)
    try {
      const payload: { name?: string; parentKey?: string | null } = {}
      if (trimmedName !== family.name) payload.name = trimmedName
      if (nextParent !== (family.parentKey ?? null)) {
        payload.parentKey = nextParent
      }
      const result = await deliveryClient.updatePlatformCatalogFamily(
        family.key,
        payload
      )
      if (result.error) {
        setError(result.error.message)
      } else {
        setConfirming(false)
        setLastChanges(result.data.changes)
        onSaved({
          key: result.data.key,
          name: result.data.name,
          parentKey: result.data.parentKey,
          changes: result.data.changes,
        })
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <li className="flex flex-col gap-2">
      <div
        className="border-line bg-raised rounded-control flex flex-col gap-2 border p-3"
        style={{ marginLeft: depth > 0 ? `${Math.min(depth, 4) * 16}px` : 0 }}
      >
        {unsaved.prompt}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <code className="text-fg font-mono font-medium">{family.key}</code>
            <span className="text-fg-muted tabular-nums">
              {family.modelCount} models
            </span>
          </div>
          {family.parentKey ? (
            <span className="text-fg-muted">
              Parent: <code className="font-mono">{family.parentKey}</code>
            </span>
          ) : (
            <Badge tone="neutral">Top level</Badge>
          )}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <label className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="text-fg-muted text-xs">Family name</span>
            <input
              type="text"
              aria-label={`Family name for ${family.key}`}
              value={name}
              onChange={(event) => {
                setName(event.target.value)
                setConfirming(false)
              }}
              disabled={saving}
              className="border-line bg-surface text-fg rounded-control h-(--console-control-sm) border px-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)"
            />
          </label>

          <label className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="text-fg-muted text-xs">Parent family</span>
            <select
              aria-label={`Parent family for ${family.key}`}
              value={parentKey}
              onChange={(event) => {
                setParentKey(event.target.value)
                setConfirming(false)
              }}
              disabled={saving}
              className="border-line bg-surface text-fg rounded-control h-(--console-control-sm) border px-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)"
            >
              <option value="">None (top level)</option>
              {parentOptions.map((option) => (
                <option key={option.key} value={option.key}>
                  {option.name} ({option.key})
                </option>
              ))}
            </select>
          </label>

          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!dirty || !trimmedName || saving}
            onClick={() => setConfirming(true)}
          >
            Save
          </Button>
        </div>

        {confirming ? (
          <div
            role="region"
            aria-label={`Confirm changes to ${family.key}`}
            className="border-line bg-filled rounded-control flex flex-wrap items-center justify-between gap-2 border p-2.5 text-xs"
          >
            <div className="text-fg">
              Confirm manual update to{' '}
              <code className="font-mono">{family.key}</code>
              {trimmedName !== family.name
                ? ` · name: "${family.name}" to "${trimmedName}"`
                : ''}
              {nextParent !== (family.parentKey ?? null)
                ? ` · parent: "${family.parentKey ?? 'None'}" to "${nextParent ?? 'None'}"`
                : ''}
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="xs"
                loading={saving}
                onClick={() => void save()}
              >
                Confirm
              </Button>
              <Button
                type="button"
                size="xs"
                variant="ghost"
                disabled={saving}
                onClick={() => setConfirming(false)}
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : null}

        {lastChanges ? (
          <Callout tone="positive" role="status" label="Family updated">
            <ChangeList changes={lastChanges} />
          </Callout>
        ) : null}

        {error ? (
          <Callout tone="negative" role="alert" label="Family update failed">
            {error}
          </Callout>
        ) : null}
      </div>

      {node.children.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {node.children.map((child) => (
            <FamilyTreeRow
              key={child.family.key}
              node={child}
              depth={depth + 1}
              sameDeveloperFamilies={sameDeveloperFamilies}
              onSaved={onSaved}
            />
          ))}
        </ul>
      ) : null}
    </li>
  )
}

export function CatalogAdminPanel({
  initialFamilies,
  developers,
  initialSources,
  initialRuns,
  nowSeconds,
}: {
  initialFamilies: readonly AiCatalogFamilySummary[]
  developers: readonly AiCatalogDeveloperSummary[]
  initialSources: readonly AiCatalogSourceStatus[]
  initialRuns: readonly AiCatalogSyncRun[]
  nowSeconds?: number
}) {
  const router = useRouter()

  // 1. Sync now state
  const [confirmingSync, setConfirmingSync] = React.useState(false)
  const [syncing, setSyncing] = React.useState(false)
  const [syncResult, setSyncResult] =
    React.useState<AiCatalogSyncTriggerResult | null>(null)
  const [syncError, setSyncError] = React.useState<string | null>(null)

  // 2. Family editing state
  const [families, setFamilies] = React.useState<AiCatalogFamilySummary[]>([
    ...initialFamilies,
  ])
  const developerKeys = React.useMemo(() => {
    const keys = new Set<string>()
    for (const family of families) {
      if (family.developerOrgKey) keys.add(family.developerOrgKey)
    }
    return [...keys].sort()
  }, [families])
  const developerNameByKey = React.useMemo(
    () => new Map(developers.map((dev) => [dev.key, dev.name])),
    [developers]
  )
  const [selectedDeveloper, setSelectedDeveloper] = React.useState<string>(
    developerKeys[0] ?? ''
  )

  // 3. Model editing state
  const [selectedModelKey, setSelectedModelKey] = React.useState('')
  const [loadedModel, setLoadedModel] = React.useState<AiModel | null>(null)
  const [loadingModel, setLoadingModel] = React.useState(false)
  const [modelName, setModelName] = React.useState('')
  const [modelDescription, setModelDescription] = React.useState('')
  const [modelLifecycle, setModelLifecycle] =
    React.useState<AiLifecycle>('active')
  const [modelDeprecatedDate, setModelDeprecatedDate] = React.useState('')
  const [modelReplacementKey, setModelReplacementKey] = React.useState('')
  const [confirmingModel, setConfirmingModel] = React.useState(false)
  const [savingModel, setSavingModel] = React.useState(false)
  const [modelError, setModelError] = React.useState<string | null>(null)
  const [modelChanges, setModelChanges] = React.useState<
    readonly AiCatalogFieldChange[] | null
  >(null)

  // 4. Sync history state
  const [sources] =
    React.useState<readonly AiCatalogSourceStatus[]>(initialSources)
  const [runs, setRuns] =
    React.useState<readonly AiCatalogSyncRun[]>(initialRuns)
  const [sourceFilter, setSourceFilter] = React.useState('')
  const [loadingRuns, setLoadingRuns] = React.useState(false)

  async function runSyncNow() {
    setSyncing(true)
    setSyncError(null)
    setSyncResult(null)
    try {
      const result = await deliveryClient.triggerPlatformCatalogSync()
      if (result.error) {
        setSyncError(result.error.message)
      } else {
        setSyncResult(result.data)
        setConfirmingSync(false)
        const runsRes = await deliveryClient.listPlatformSyncRuns({
          source: sourceFilter || undefined,
          limit: 20,
        })
        if (runsRes.data) setRuns(runsRes.data.data)
        router.refresh()
      }
    } finally {
      setSyncing(false)
    }
  }

  async function selectModel(nextKey: string) {
    setSelectedModelKey(nextKey)
    setConfirmingModel(false)
    setModelError(null)
    setModelChanges(null)
    if (!nextKey) {
      setLoadedModel(null)
      return
    }
    setLoadingModel(true)
    try {
      const result = await deliveryClient.getPlatformCatalogModel(nextKey)
      if (result.error) {
        setModelError(result.error.message)
        setLoadedModel(null)
      } else {
        const model = result.data
        setLoadedModel(model)
        setModelName(model.name)
        setModelDescription(model.description ?? '')
        setModelLifecycle((model.lifecycle as AiLifecycle) ?? 'unknown')
        setModelDeprecatedDate(unixToDateInput(model.deprecatedAt))
        setModelReplacementKey(extractReplacementModelKey(model.metadata))
      }
    } finally {
      setLoadingModel(false)
    }
  }

  const pendingModelPayload = React.useMemo(() => {
    if (!loadedModel) return null
    const payload: {
      name?: string
      description?: string | null
      lifecycle?: AiLifecycle
      deprecatedAt?: number | null
      replacementModelKey?: string | null
    } = {}
    const trimmedName = modelName.trim()
    if (trimmedName && trimmedName !== loadedModel.name) {
      payload.name = trimmedName
    }
    const nextDescription = modelDescription.trim() || null
    if (nextDescription !== (loadedModel.description ?? null)) {
      payload.description = nextDescription
    }
    if (modelLifecycle !== (loadedModel.lifecycle ?? 'unknown')) {
      payload.lifecycle = modelLifecycle
    }
    const nextDeprecatedAt = dateInputToUnix(modelDeprecatedDate)
    if (nextDeprecatedAt !== (loadedModel.deprecatedAt ?? null)) {
      payload.deprecatedAt = nextDeprecatedAt
    }
    const prevReplacement = extractReplacementModelKey(loadedModel.metadata)
    const nextReplacement = modelReplacementKey.trim() || null
    if ((nextReplacement ?? '') !== prevReplacement) {
      payload.replacementModelKey = nextReplacement
    }
    return payload
  }, [
    loadedModel,
    modelName,
    modelDescription,
    modelLifecycle,
    modelDeprecatedDate,
    modelReplacementKey,
  ])

  const hasModelChanges =
    pendingModelPayload !== null && Object.keys(pendingModelPayload).length > 0
  const unsavedModel = useDraftGuard(hasModelChanges)

  async function saveModelChanges() {
    if (!loadedModel || !pendingModelPayload || !hasModelChanges) return
    setSavingModel(true)
    setModelError(null)
    try {
      const result = await deliveryClient.updatePlatformCatalogModel(
        loadedModel.key,
        pendingModelPayload
      )
      if (result.error) {
        setModelError(result.error.message)
      } else {
        const updated = result.data.model
        setLoadedModel(updated)
        setModelName(updated.name)
        setModelDescription(updated.description ?? '')
        setModelLifecycle((updated.lifecycle as AiLifecycle) ?? 'unknown')
        setModelDeprecatedDate(unixToDateInput(updated.deprecatedAt))
        setModelReplacementKey(extractReplacementModelKey(updated.metadata))
        setModelChanges(result.data.changes)
        setConfirmingModel(false)
        router.refresh()
      }
    } finally {
      setSavingModel(false)
    }
  }

  async function changeSourceFilter(nextSource: string) {
    setSourceFilter(nextSource)
    setLoadingRuns(true)
    try {
      const result = await deliveryClient.listPlatformSyncRuns({
        source: nextSource || undefined,
        limit: 20,
      })
      if (result.data) setRuns(result.data.data)
    } finally {
      setLoadingRuns(false)
    }
  }

  const visibleFamilies = React.useMemo(() => {
    if (!selectedDeveloper) return families
    return families.filter(
      (family) => family.developerOrgKey === selectedDeveloper
    )
  }, [families, selectedDeveloper])

  const familyTrees = React.useMemo(
    () => buildFamilyTrees(visibleFamilies),
    [visibleFamilies]
  )

  return (
    <div className="flex flex-col gap-6">
      {/* 1. Sync now */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base">Catalogue sync</CardTitle>
              <p className="text-fg-muted mt-0.5 text-xs">
                Run models.dev and OpenRouter sync now and reconcile exact
                observations.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              disabled={syncing}
              onClick={() => setConfirmingSync(true)}
            >
              Sync now
            </Button>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {confirmingSync ? (
            <div
              role="region"
              aria-label="Confirm catalogue sync"
              className="border-line bg-filled rounded-control flex flex-wrap items-center justify-between gap-3 border p-3 text-sm"
            >
              <p className="text-fg">
                Run an immediate sync from models.dev and OpenRouter?
              </p>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  loading={syncing}
                  onClick={() => void runSyncNow()}
                >
                  Confirm sync
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={syncing}
                  onClick={() => setConfirmingSync(false)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : null}

          {syncResult ? (
            <Callout tone="positive" role="status" label="Sync completed">
              {syncResult.skipped === 'already-running' ? (
                <p>A catalogue sync is already running.</p>
              ) : (
                <div className="flex flex-col gap-1 text-xs">
                  {(syncResult.runs ?? []).map((run, idx) => (
                    <p key={idx}>
                      <strong className="text-fg">
                        {String(run['source'] ?? 'source')}
                      </strong>
                      : {String(run['status'] ?? 'completed')}
                    </p>
                  ))}
                  {syncResult.reconciliation ? (
                    <p>
                      Reconciled {syncResult.reconciliation.resolved}{' '}
                      observations (
                      {syncResult.reconciliation.executionsUpdated} executions
                      updated).
                    </p>
                  ) : null}
                </div>
              )}
            </Callout>
          ) : null}

          {syncError ? (
            <Callout tone="negative" role="alert" label="Sync failed">
              {syncError}
            </Callout>
          ) : null}
        </CardContent>
      </Card>

      {/* 2. Family editing */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base">Model families</CardTitle>
              <p className="text-fg-muted mt-0.5 text-xs">
                Rename families or reassign their parent within the same
                developer. Manual edits are preserved across syncs.
              </p>
            </div>
            {developerKeys.length > 0 ? (
              <label className="flex items-center gap-2 text-xs">
                <span className="text-fg-muted">Developer</span>
                <select
                  aria-label="Filter families by developer"
                  value={selectedDeveloper}
                  onChange={(event) => setSelectedDeveloper(event.target.value)}
                  className="border-line bg-raised text-fg rounded-control h-(--console-control-sm) border px-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)"
                >
                  {developerKeys.map((devKey) => (
                    <option key={devKey} value={devKey}>
                      {developerNameByKey.get(devKey) ?? devKey}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </div>
        </CardHeader>
        <CardContent>
          {familyTrees.length === 0 ? (
            <p className="text-fg-muted text-sm">No families available.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {familyTrees.map((node) => (
                <FamilyTreeRow
                  key={node.family.key}
                  node={node}
                  depth={0}
                  sameDeveloperFamilies={visibleFamilies}
                  onSaved={(updated) => {
                    setFamilies((prev) =>
                      prev.map((row) =>
                        row.key === updated.key
                          ? {
                              ...row,
                              name: updated.name,
                              parentKey: updated.parentKey,
                            }
                          : row
                      )
                    )
                    router.refresh()
                  }}
                />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* 3. Model editing */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Manual model overrides</CardTitle>
          <p className="text-fg-muted mt-0.5 text-xs">
            Override global model metadata without freezing upstream fields on
            future syncs.
          </p>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {unsavedModel.prompt}
          <div className="max-w-md">
            <span className="text-fg-muted mb-1 block text-xs">
              Select a model to edit
            </span>
            <ModelPicker
              value={selectedModelKey ? { modelKey: selectedModelKey } : null}
              onChange={(next) =>
                unsavedModel.requestLeave(
                  () => void selectModel(next?.modelKey ?? '')
                )
              }
              placeholder="Search models"
              disabled={loadingModel || savingModel}
            />
          </div>

          {loadingModel ? (
            <p className="text-fg-muted text-sm">
              <Spinner aria-label="Loading model details" />
            </p>
          ) : null}

          {loadedModel ? (
            <div className="border-line flex flex-col gap-4 border-t pt-4">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <code className="text-fg font-mono font-semibold">
                  {loadedModel.key}
                </code>
                <Badge tone="neutral">
                  Source: {loadedModel.sourceKey ?? 'unknown'}
                </Badge>
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                <label className="flex flex-col gap-1">
                  <span className="text-fg-muted text-xs">Display name</span>
                  <input
                    type="text"
                    aria-label="Model display name"
                    value={modelName}
                    onChange={(event) => {
                      setModelName(event.target.value)
                      setConfirmingModel(false)
                    }}
                    disabled={savingModel}
                    className="border-line bg-raised text-fg rounded-control h-(--console-control) border px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-fg-muted text-xs">Lifecycle</span>
                  <select
                    aria-label="Model lifecycle"
                    value={modelLifecycle}
                    onChange={(event) => {
                      setModelLifecycle(event.target.value as AiLifecycle)
                      setConfirmingModel(false)
                    }}
                    disabled={savingModel}
                    className="border-line bg-raised text-fg rounded-control h-(--console-control) border px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)"
                  >
                    {AI_LIFECYCLES.map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-fg-muted text-xs">
                    Deprecation date (UTC)
                  </span>
                  <input
                    type="date"
                    aria-label="Deprecation date"
                    value={modelDeprecatedDate}
                    onChange={(event) => {
                      setModelDeprecatedDate(event.target.value)
                      setConfirmingModel(false)
                    }}
                    disabled={savingModel}
                    className="border-line bg-raised text-fg rounded-control h-(--console-control) border px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)"
                  />
                </label>

                <div className="flex flex-col gap-1">
                  <span className="text-fg-muted text-xs">
                    Replacement model
                  </span>
                  <ModelPicker
                    value={
                      modelReplacementKey
                        ? { modelKey: modelReplacementKey }
                        : null
                    }
                    onChange={(next) => {
                      setModelReplacementKey(next?.modelKey ?? '')
                      setConfirmingModel(false)
                    }}
                    placeholder="Choose replacement model"
                    disabled={savingModel}
                  />
                </div>
              </div>

              <label className="flex flex-col gap-1">
                <span className="text-fg-muted text-xs">Description</span>
                <textarea
                  aria-label="Model description"
                  value={modelDescription}
                  onChange={(event) => {
                    setModelDescription(event.target.value)
                    setConfirmingModel(false)
                  }}
                  rows={3}
                  disabled={savingModel}
                  className="border-line bg-raised text-fg rounded-control border p-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)"
                />
              </label>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={!hasModelChanges || savingModel}
                  onClick={() => setConfirmingModel(true)}
                >
                  Save model changes
                </Button>
              </div>

              {confirmingModel && pendingModelPayload ? (
                <div
                  role="region"
                  aria-label="Confirm model changes"
                  className="border-line bg-filled rounded-control flex flex-wrap items-center justify-between gap-3 border p-3 text-xs"
                >
                  <div className="text-fg">
                    Confirm manual overrides on{' '}
                    <code className="font-mono">{loadedModel.key}</code>:{' '}
                    {Object.keys(pendingModelPayload).join(', ')}.
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="xs"
                      loading={savingModel}
                      onClick={() => void saveModelChanges()}
                    >
                      Confirm
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      disabled={savingModel}
                      onClick={() => setConfirmingModel(false)}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {modelChanges ? (
            <Callout tone="positive" role="status" label="Model updated">
              <ChangeList changes={modelChanges} />
            </Callout>
          ) : null}

          {modelError ? (
            <Callout tone="negative" role="alert" label="Model update failed">
              {modelError}
            </Callout>
          ) : null}
        </CardContent>
      </Card>

      {/* 4. Sync history */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-end gap-2">
          <label className="flex items-center gap-2 text-xs">
            <span className="text-fg-muted">Filter history by source</span>
            <select
              aria-label="Filter sync runs by source"
              value={sourceFilter}
              onChange={(event) => void changeSourceFilter(event.target.value)}
              disabled={loadingRuns}
              className="border-line bg-raised text-fg rounded-control h-(--console-control-sm) border px-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)"
            >
              <option value="">All sources</option>
              {sources.map((source) => (
                <option key={source.key} value={source.key}>
                  {source.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <CatalogSyncStatus
          sources={sources}
          runs={runs}
          nowSeconds={nowSeconds}
          heading="Sync history"
        />
      </div>
    </div>
  )
}
