'use client'

import { useState } from 'react'
import type { Initiative } from '@876/projects/contracts'

import { DetailHero } from '@/components/patterns/detail/detail-hero'
import { SparklesIcon } from '@/components/ui/icons'
import { Badge } from '@/design-system/primitives/badge'
import { IconTile } from '@/design-system/primitives/icon-tile'
import { request } from '@/lib/client/request'
import { LabelGroupPicker } from '@/features/projects/components/label-group-picker'
import {
  toggleLabelSelection,
  type GroupableLabel,
} from '@/features/projects/label-groups'

import {
  HEALTH_LABEL,
  PRECISION_LABEL,
  PRIORITY_LABEL,
  STATUS_LABEL,
  formatPrecisionDate,
  initiativeHealthTone,
} from './initiative-display'
import {
  dateInputToSeconds,
  secondsToDateInput,
  type InitiativeFields,
} from './initiative-input'
import { useInitiativeSave } from './use-initiative-save'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Input } from '@/design-system/forms/input'
import { Button } from '@/design-system/primitives/button'
import { Callout } from '@/design-system/data/callout'
import { Textarea } from '@/design-system/forms/textarea'

type Option = { value: string; label: string }

const entries = (labels: Record<string, string>): Option[] =>
  Object.entries(labels).map(([value, label]) => ({ value, label }))

export function InitiativeHeader({
  initiative,
  owners,
  teams,
  labels,
  selectedLabelIds,
  labelsLoaded = true,
  canEdit,
}: {
  initiative: Initiative
  owners: readonly Option[]
  teams: readonly Option[]
  labels: readonly GroupableLabel[]
  selectedLabelIds: readonly string[]
  labelsLoaded?: boolean
  canEdit: boolean
}) {
  const {
    base,
    edits,
    setEdits,
    pending,
    error,
    conflict,
    save,
    reload,
    discard,
  } = useInitiativeSave(initiative)
  const [labelIds, setLabelIds] = useState<readonly string[]>(selectedLabelIds)
  const [labelPending, setLabelPending] = useState(false)
  const [labelError, setLabelError] = useState<string | null>(null)

  const value = <K extends keyof InitiativeFields>(key: K) =>
    (key in edits ? edits[key] : base[key as keyof Initiative]) as never
  const dirtyText = (['name', 'summary', 'description'] as const).filter(
    (key) => key in edits
  )
  const hasEdits = Object.keys(edits).length > 0
  const ownerName = (id: string | null) =>
    id
      ? (owners.find((o) => o.value === id)?.label ?? 'Former member')
      : 'No owner'
  const teamName = (id: string | null) =>
    id
      ? (teams.find((t) => t.value === id)?.label ?? 'Unknown')
      : 'No lead Team'

  async function toggleLabel(id: string) {
    if (!labelsLoaded || labelPending) return
    const next = toggleLabelSelection(labels, labelIds, id)
    setLabelPending(true)
    setLabelIds(next)
    setLabelError(null)
    try {
      const result = await request(
        `/api/initiatives/${encodeURIComponent(base.id)}/labels`,
        {
          method: 'PUT',
          body: JSON.stringify({ labelIds: next }),
        }
      )
      if (result.error) {
        setLabelIds(labelIds)
        setLabelError(result.error.message)
      }
    } catch {
      setLabelIds(labelIds)
      setLabelError('Could not reach 876 Projects. Try again.')
    } finally {
      setLabelPending(false)
    }
  }

  const field = (label: string, control: React.ReactNode) => (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-fg-muted text-caption">{label}</span>
      {control}
    </div>
  )

  function select(
    key: 'status' | 'priority' | 'ownerUserId' | 'leadTeamId',
    label: string,
    options: Option[],
    readOnly: string
  ) {
    const current = (value(key) as string | null) ?? ''
    return field(
      label,
      canEdit ? (
        <NativeSelect
          aria-label={label}
          value={current}
          disabled={pending}
          onChange={(event) => {
            const next = event.target.value
            const patch = {
              [key]: key.endsWith('Id') ? next || null : next,
            } as InitiativeFields
            setEdits((e) => ({ ...e, ...patch }))
            void save(patch)
          }}
        >
          {current && !options.some((option) => option.value === current) ? (
            <option value={current}>{readOnly}</option>
          ) : null}
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </NativeSelect>
      ) : (
        <span className="text-fg text-small">{readOnly}</span>
      )
    )
  }

  function dateField(which: 'start' | 'target') {
    const dateKey = `${which}Date` as 'startDate' | 'targetDate'
    const precisionKey = `${which}DatePrecision` as
      'startDatePrecision' | 'targetDatePrecision'
    const seconds = value(dateKey) as number | null
    const precision = value(precisionKey) as Initiative['startDatePrecision']
    const label = which === 'start' ? 'Start date' : 'Target date'
    return field(
      label,
      canEdit ? (
        <span className="flex flex-wrap gap-2">
          <Input
            type="date"
            aria-label={label}
            value={secondsToDateInput(seconds)}
            disabled={pending}
            onChange={(event) => {
              const patch = {
                [dateKey]: dateInputToSeconds(event.target.value),
              } as InitiativeFields
              setEdits((e) => ({ ...e, ...patch }))
              void save(patch)
            }}
          />
          <NativeSelect
            aria-label={`${label} precision`}
            value={precision}
            disabled={pending}
            onChange={(event) => {
              const patch = {
                [precisionKey]: event.target.value,
              } as InitiativeFields
              setEdits((e) => ({ ...e, ...patch }))
              void save(patch)
            }}
          >
            {entries(PRECISION_LABEL).map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </NativeSelect>
        </span>
      ) : (
        <span className="text-fg text-small">
          {formatPrecisionDate(seconds, precision)}
        </span>
      )
    )
  }

  return (
    <section aria-label="Initiative details" className="flex flex-col gap-4">
      {conflict ? (
        <div
          role="alert"
          className="border-warn bg-warn/10 flex flex-col gap-2 rounded-lg border p-3"
        >
          <p className="text-fg text-small font-medium">
            Someone else changed this Initiative. Your changes were not saved.
          </p>
          <p className="text-fg-muted text-caption">
            Your draft is kept below. Load the latest version, then apply your
            changes on top of it.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" onClick={reload}>
              Load latest
            </Button>
            <Button
              type="button"
              disabled={pending}
              onClick={() => void save(edits)}
            >
              Apply my changes
            </Button>
            <Button type="button" variant="secondary" onClick={discard}>
              Discard my changes
            </Button>
          </div>
        </div>
      ) : error ? (
        <Callout tone="negative" role="alert" label="Change not saved">
          {error}
        </Callout>
      ) : null}

      {canEdit ? (
        <div className="flex flex-col gap-3">
          <DetailHero
            icon={
              <IconTile tone="amber" variant="solid" size="xl">
                <SparklesIcon aria-hidden="true" />
              </IconTile>
            }
            title={base.name}
            status={
              base.health === 'at-risk' || base.health === 'off-track' ? (
                <Badge tone={initiativeHealthTone(base.health)}>
                  {HEALTH_LABEL[base.health]}
                </Badge>
              ) : undefined
            }
            description={base.summary ?? undefined}
          />
          <label className="flex flex-col gap-1">
            <span className="text-fg-muted text-caption">Name</span>
            <Input
              value={(value('name') as string) ?? ''}
              maxLength={200}
              onChange={(event) =>
                setEdits((e) => ({ ...e, name: event.target.value }))
              }
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-fg-muted text-caption">Summary</span>
            <Input
              value={(value('summary') as string | null) ?? ''}
              maxLength={500}
              onChange={(event) =>
                setEdits((e) => ({ ...e, summary: event.target.value || null }))
              }
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-fg-muted text-caption">Description</span>
            <Textarea
              rows={5}
              value={(value('description') as string | null) ?? ''}
              onChange={(event) =>
                setEdits((e) => ({
                  ...e,
                  description: event.target.value || null,
                }))
              }
            />
          </label>
          {dirtyText.length > 0 ? (
            <div className="flex gap-2">
              <Button
                type="button"
                disabled={
                  pending ||
                  (dirtyText.includes('name') &&
                    !String(edits.name ?? '').trim())
                }
                onClick={() =>
                  void save(
                    Object.fromEntries(
                      dirtyText.map((key) => [key, edits[key]])
                    ) as InitiativeFields
                  )
                }
              >
                Save changes
              </Button>
              <Button type="button" variant="secondary" onClick={discard}>
                Discard
              </Button>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <DetailHero
            responsive
            iconDesktop="hide"
            icon={
              <IconTile tone="amber" variant="solid" size="xl">
                <SparklesIcon aria-hidden="true" />
              </IconTile>
            }
            title={base.name}
            description={base.summary ?? undefined}
          />
          {base.description ? (
            <p className="text-fg text-small [overflow-wrap:anywhere] whitespace-pre-wrap">
              {base.description}
            </p>
          ) : null}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {select(
          'status',
          'Status',
          entries(STATUS_LABEL),
          STATUS_LABEL[base.status]
        )}
        {select(
          'priority',
          'Priority',
          entries(PRIORITY_LABEL),
          PRIORITY_LABEL[base.priority]
        )}
        {select(
          'ownerUserId',
          'Owner',
          [{ value: '', label: 'No owner' }, ...owners],
          ownerName(base.ownerUserId)
        )}
        {select(
          'leadTeamId',
          'Lead Team',
          [{ value: '', label: 'No lead Team' }, ...teams],
          teamName(base.leadTeamId)
        )}
        {dateField('start')}
        {dateField('target')}
        {field(
          'Health',
          <span className="flex flex-col gap-1">
            <Badge tone={initiativeHealthTone(base.health)}>
              {HEALTH_LABEL[base.health]}
            </Badge>
            <span className="text-fg-muted text-caption">
              Changes when you publish an Update.
            </span>
          </span>
        )}
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="text-fg-muted text-caption">Labels</legend>
        {!labelsLoaded ? (
          <p className="text-fg-muted text-small">
            Labels could not be loaded. Reload before editing them.
          </p>
        ) : labels.length === 0 ? (
          <p className="text-fg-muted text-small">No labels exist yet.</p>
        ) : canEdit ? (
          <LabelGroupPicker
            labels={labels}
            selectedIds={labelIds}
            disabled={labelPending}
            onToggle={(id) => void toggleLabel(id)}
          />
        ) : (
          <p className="text-fg text-small">
            {labels
              .filter((l) => labelIds.includes(l.id))
              .map((l) => l.name)
              .join(', ') || 'No labels'}
          </p>
        )}
        {labelError ? (
          <Callout tone="negative" role="alert" label="Labels not saved">
            {labelError}
          </Callout>
        ) : null}
      </fieldset>
      {hasEdits && !conflict && !dirtyText.length && pending ? (
        <p className="text-fg-muted text-caption" role="status">
          Saving…
        </p>
      ) : null}
    </section>
  )
}
