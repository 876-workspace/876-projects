'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import type {
  AiCatalogSearchResult,
  AiHarness,
  AiModelObservation,
  AiObservationLookupResult,
} from '@876/projects/contracts'
import { resolveModelLogoKey } from '@876/projects/shared/ai-branding/identity'
import { AiBrandIcon } from '@/ai/branding/react/ai-brand-icon'
import { formatUtcDate } from '@/ai/catalog/format'
import { ModelName } from '@/ai/catalog/model-name'
import { ModelPicker } from '@/ai/catalog/model-picker'
import { useDraftGuard } from '@/design-system/adaptive/form/use-draft-guard'
import { Callout } from '@/design-system/data/callout'
import { Card, CardContent } from '@/design-system/data/card'
import { Badge } from '@/design-system/primitives/badge'
import { Button } from '@/design-system/primitives/button'
import { deliveryClient } from '@/lib/client/delivery'

const HF_REPO_RE = /^([\w.-]+\/[\w.-]+)(?:@([\w./-]+))?$/

export function isHuggingFaceRepoIdentifier(raw: string): boolean {
  const match = HF_REPO_RE.exec(raw.trim())
  if (!match) return false
  return !match[1]!.split('/').some((part) => part === '.' || part === '..')
}

export type ObservationInboxItem = {
  observation: AiModelObservation
  suggestions: readonly AiCatalogSearchResult[]
}

function formatUtcDateTime(unixSeconds: number | null | undefined): string {
  if (unixSeconds === null || unixSeconds === undefined) return '—'
  const date = new Date(unixSeconds * 1000)
  if (Number.isNaN(date.getTime())) return '—'
  return `${formatUtcDate(unixSeconds)} ${String(date.getUTCHours()).padStart(2, '0')}:${String(date.getUTCMinutes()).padStart(2, '0')} UTC`
}

export function ObservationInboxRow({
  item,
  harness,
}: {
  item: ObservationInboxItem
  harness?: Pick<AiHarness, 'key' | 'name' | 'iconKey'> | null
}) {
  const router = useRouter()
  const { observation, suggestions } = item
  const affectedCount = observation.affectedExecutionCount ?? 0
  const isUnresolved =
    observation.resolutionStatus === 'unresolved' ||
    observation.resolutionStatus === 'pending'
  const canLookupHf = isHuggingFaceRepoIdentifier(
    observation.rawModelIdentifier
  )

  const [modelKey, setModelKey] = React.useState('')
  const [note, setNote] = React.useState('')
  const draft = JSON.stringify([modelKey.trim(), note.trim()])
  const [sent, setSent] = React.useState(() => JSON.stringify(['', '']))
  const unsaved = useDraftGuard(draft !== sent)
  const [confirmingResolve, setConfirmingResolve] = React.useState(false)
  const [pendingAction, setPendingAction] = React.useState<
    'resolve' | 'reject' | 'reopen' | 'lookup' | null
  >(null)
  const [error, setError] = React.useState<string | null>(null)
  const [resolvedMessage, setResolvedMessage] = React.useState<string | null>(
    null
  )
  const [lookupResult, setLookupResult] =
    React.useState<AiObservationLookupResult | null>(null)

  async function runReconcile(action: 'resolve' | 'reject' | 'reopen') {
    setPendingAction(action)
    setError(null)
    setResolvedMessage(null)
    try {
      const trimmedNote = note.trim()
      const payload =
        action === 'resolve'
          ? {
              action: 'resolve' as const,
              modelKey: modelKey.trim(),
              ...(trimmedNote ? { note: trimmedNote } : {}),
            }
          : {
              action,
              ...(trimmedNote ? { note: trimmedNote } : {}),
            }
      const result = await deliveryClient.reconcileObservation(
        observation.id,
        payload
      )
      if (result.error) {
        setError(result.error.message)
      } else {
        setConfirmingResolve(false)
        setSent(draft)
        if (action === 'resolve') {
          const updated = result.data.executionsUpdated ?? affectedCount
          setResolvedMessage(`Updated ${updated} executions`)
        }
        router.refresh()
      }
    } finally {
      setPendingAction(null)
    }
  }

  async function runHuggingFaceLookup() {
    setPendingAction('lookup')
    setError(null)
    try {
      const result = await deliveryClient.lookupObservation(observation.id)
      if (result.error) {
        setError(result.error.message)
      } else {
        setLookupResult(result.data)
      }
    } finally {
      setPendingAction(null)
    }
  }

  const statusTone =
    observation.resolutionStatus === 'resolved'
      ? 'positive'
      : observation.resolutionStatus === 'rejected'
        ? 'neutral'
        : 'amber'

  return (
    <Card data-testid={`observation-row-${observation.id}`}>
      <CardContent className="flex flex-col gap-3">
        {unsaved.prompt}
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <code className="text-fg font-mono text-sm font-semibold break-all">
                {observation.rawModelIdentifier}
              </code>
              <Badge tone={statusTone}>{observation.resolutionStatus}</Badge>
            </div>
            {observation.normalizedIdentifier &&
            observation.normalizedIdentifier !==
              observation.rawModelIdentifier ? (
              <p className="text-fg-muted mt-0.5 text-xs">
                Normalised:{' '}
                <code className="font-mono">
                  {observation.normalizedIdentifier}
                </code>
              </p>
            ) : null}
          </div>

          <div className="text-fg-muted flex flex-wrap items-center gap-3 text-xs tabular-nums">
            <span>
              <strong className="text-fg">{observation.occurrenceCount}</strong>{' '}
              occurrences
            </span>
            <span>
              <strong className="text-fg">{affectedCount}</strong> executions
              affected
            </span>
          </div>
        </div>

        <dl className="text-fg-muted grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-5">
          <div>
            <dt className="text-fg-faint">Harness</dt>
            <dd className="text-fg mt-0.5 flex items-center gap-1.5">
              {observation.harnessKey ? (
                <>
                  <AiBrandIcon
                    iconKey={harness?.iconKey ?? observation.harnessKey}
                    name={harness?.name ?? observation.harnessKey}
                    size={14}
                  />
                  <span>{harness?.name ?? observation.harnessKey}</span>
                </>
              ) : (
                <span>—</span>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-fg-faint">Route</dt>
            <dd className="text-fg mt-0.5">{observation.routeKey ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-fg-faint">Provider</dt>
            <dd className="text-fg mt-0.5">
              {observation.reportedProviderKey ?? '—'}
            </dd>
          </div>
          <div>
            <dt className="text-fg-faint">First seen</dt>
            <dd className="text-fg mt-0.5 tabular-nums">
              {formatUtcDateTime(observation.firstSeenAt)}
            </dd>
          </div>
          <div>
            <dt className="text-fg-faint">Last seen</dt>
            <dd className="text-fg mt-0.5 tabular-nums">
              {formatUtcDateTime(observation.lastSeenAt)}
            </dd>
          </div>
        </dl>

        {isUnresolved && suggestions.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-fg-muted text-xs font-medium">Suggested</span>
            {suggestions.slice(0, 3).map((suggestion) => {
              const selected = modelKey === suggestion.model.key
              const suggestionLogoKey =
                resolveModelLogoKey({
                  model: suggestion.model.key,
                  iconKey: suggestion.model.iconKey
                    ?.trim()
                    .startsWith('models/')
                    ? suggestion.model.iconKey
                    : null,
                }) ??
                resolveModelLogoKey({
                  model: suggestion.model.name,
                  developerLogoKey: suggestion.model.developerLogoKey,
                  iconKey: suggestion.model.iconKey,
                })
              return (
                <button
                  key={suggestion.model.key}
                  type="button"
                  onClick={() => {
                    setModelKey(suggestion.model.key)
                    setConfirmingResolve(false)
                  }}
                  aria-pressed={selected}
                  className={
                    selected
                      ? 'border-accent bg-filled text-fg rounded-control inline-flex items-center gap-1.5 border px-2.5 py-1 text-xs font-medium'
                      : 'border-line bg-raised text-fg hover:bg-hover rounded-control inline-flex items-center gap-1.5 border px-2.5 py-1 text-xs transition-colors'
                  }
                >
                  {suggestionLogoKey ? (
                    <AiBrandIcon
                      iconKey={suggestionLogoKey}
                      name={suggestion.model.name}
                      size={14}
                    />
                  ) : null}
                  <span>{suggestion.model.name}</span>
                  <span className="text-fg-muted font-mono">
                    {suggestion.model.key}
                  </span>
                </button>
              )
            })}
          </div>
        ) : null}

        {isUnresolved ? (
          <div className="border-line flex flex-col gap-3 border-t pt-3">
            <div className="flex flex-col gap-3 md:flex-row md:items-end">
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="text-fg-muted text-xs">Canonical model</span>
                <ModelPicker
                  value={modelKey ? { modelKey } : null}
                  onChange={(next) => {
                    setModelKey(next?.modelKey ?? '')
                    setConfirmingResolve(false)
                  }}
                  placeholder="Choose a model"
                  disabled={pendingAction !== null}
                />
              </div>

              <label className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="text-fg-muted text-xs">Note (optional)</span>
                <input
                  type="text"
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  maxLength={2000}
                  placeholder="Why this mapping or rejection applies"
                  disabled={pendingAction !== null}
                  className="border-line bg-raised text-fg placeholder:text-fg-faint rounded-control h-(--console-control) border px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)"
                />
              </label>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={pendingAction !== null || !modelKey.trim()}
                  onClick={() => setConfirmingResolve(true)}
                >
                  Resolve
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  loading={pendingAction === 'reject'}
                  disabled={pendingAction !== null}
                  onClick={() => void runReconcile('reject')}
                >
                  Reject
                </Button>
                {canLookupHf ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    loading={pendingAction === 'lookup'}
                    disabled={pendingAction !== null}
                    onClick={() => void runHuggingFaceLookup()}
                  >
                    Look up on Hugging Face
                  </Button>
                ) : null}
              </div>
            </div>

            {confirmingResolve ? (
              <div
                role="region"
                aria-label="Confirm observation resolution"
                className="border-line bg-filled rounded-control flex flex-wrap items-center justify-between gap-3 border p-3 text-sm"
              >
                <p className="text-fg">
                  Resolve{' '}
                  <code className="font-mono">
                    {observation.rawModelIdentifier}
                  </code>{' '}
                  to <code className="font-mono">{modelKey}</code>. This updates{' '}
                  {affectedCount} past executions.
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    loading={pendingAction === 'resolve'}
                    disabled={pendingAction !== null}
                    onClick={() => void runReconcile('resolve')}
                  >
                    Confirm resolve
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={pendingAction !== null}
                    onClick={() => setConfirmingResolve(false)}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            ) : null}

            {lookupResult ? (
              <div
                role="status"
                className="border-line bg-raised rounded-control flex flex-col gap-1.5 border p-3 text-xs"
              >
                {lookupResult.found ? (
                  <>
                    <div className="text-fg font-medium">
                      Hugging Face match
                    </div>
                    <div className="text-fg-muted flex flex-wrap gap-x-4 gap-y-1">
                      <span>Author: {lookupResult.author ?? '—'}</span>
                      <span>License: {lookupResult.license ?? '—'}</span>
                      <span>
                        Base models:{' '}
                        {lookupResult.baseModels.length > 0
                          ? lookupResult.baseModels.join(', ')
                          : '—'}
                      </span>
                    </div>
                    {lookupResult.suggestedModelKey ? (
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        <span className="text-fg-muted">
                          Suggested model:{' '}
                          <code className="text-fg font-mono">
                            {lookupResult.suggestedModelKey}
                          </code>
                        </span>
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() => {
                            setModelKey(lookupResult.suggestedModelKey ?? '')
                            setConfirmingResolve(false)
                          }}
                        >
                          Use suggestion
                        </Button>
                      </div>
                    ) : null}
                  </>
                ) : (
                  <p className="text-fg-muted">Not found on Hugging Face.</p>
                )}
              </div>
            ) : null}
          </div>
        ) : (
          <div className="border-line flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs">
            <div className="text-fg-muted flex flex-wrap items-center gap-3">
              {observation.resolvedModelKey ? (
                <span className="inline-flex items-center gap-1.5">
                  Resolved to{' '}
                  <ModelName
                    modelKey={observation.resolvedModelKey}
                    name={observation.resolvedModelKey}
                  />
                </span>
              ) : null}
              {observation.resolutionNote ? (
                <span>Note: {observation.resolutionNote}</span>
              ) : null}
            </div>
            <Button
              type="button"
              variant="outline"
              size="xs"
              loading={pendingAction === 'reopen'}
              disabled={pendingAction !== null}
              onClick={() => void runReconcile('reopen')}
            >
              Reopen
            </Button>
          </div>
        )}

        {resolvedMessage ? (
          <Callout tone="positive" role="status" label="Observation resolved">
            {resolvedMessage}
          </Callout>
        ) : null}

        {error ? (
          <Callout tone="negative" role="alert" label="Action failed">
            {error}
          </Callout>
        ) : null}
      </CardContent>
    </Card>
  )
}

const STATUS_FILTERS = [
  { key: 'unresolved', label: 'Unresolved' },
  { key: 'resolved', label: 'Resolved' },
  { key: 'rejected', label: 'Rejected' },
] as const

export function ObservationInbox({
  items,
  harnesses,
  activeStatus,
  activeHarness,
}: {
  items: readonly ObservationInboxItem[]
  harnesses: readonly Pick<AiHarness, 'key' | 'name' | 'iconKey'>[]
  activeStatus: 'unresolved' | 'resolved' | 'rejected'
  activeHarness: string
}) {
  const router = useRouter()
  const harnessByKey = React.useMemo(
    () => new Map(harnesses.map((h) => [h.key, h])),
    [harnesses]
  )

  function navigate(nextStatus: string, nextHarness: string) {
    const params = new URLSearchParams()
    if (nextStatus && nextStatus !== 'unresolved') {
      params.set('status', nextStatus)
    }
    if (nextHarness) {
      params.set('harness', nextHarness)
    }
    const qs = params.toString()
    router.push(
      qs ? `/runs/ai-catalog/review?${qs}` : '/runs/ai-catalog/review'
    )
  }

  return (
    <section aria-label="Observation inbox" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Observation status filter"
          className="flex flex-wrap items-center gap-1"
        >
          {STATUS_FILTERS.map((filter) => {
            const selected = filter.key === activeStatus
            return (
              <Button
                key={filter.key}
                type="button"
                size="sm"
                variant={selected ? 'secondary' : 'ghost'}
                aria-pressed={selected}
                onClick={() => navigate(filter.key, activeHarness)}
              >
                {filter.label}
              </Button>
            )
          })}
        </div>

        <label className="flex items-center gap-2 text-xs">
          <span className="text-fg-muted">Harness</span>
          <select
            aria-label="Filter by harness"
            value={activeHarness}
            onChange={(event) => navigate(activeStatus, event.target.value)}
            className="border-line bg-raised text-fg rounded-control h-(--console-control-sm) border px-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)"
          >
            <option value="">All harnesses</option>
            {harnesses.map((harness) => (
              <option key={harness.key} value={harness.key}>
                {harness.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {items.length === 0 ? (
        <Card>
          <CardContent className="text-fg-muted py-8 text-center text-sm">
            No {activeStatus} observations
            {activeHarness
              ? ` for ${harnessByKey.get(activeHarness)?.name ?? activeHarness}`
              : ''}
            .
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          {items.map((item) => (
            <ObservationInboxRow
              key={item.observation.id}
              item={item}
              harness={
                item.observation.harnessKey
                  ? (harnessByKey.get(item.observation.harnessKey) ?? null)
                  : null
              }
            />
          ))}
        </div>
      )}
    </section>
  )
}
