'use client'

import { useId, useState } from 'react'
import { NativeSelect } from '@/design-system/forms/native-select'
import { deliveryClient } from '@/lib/client/delivery'
import type { PresenceExecution } from './types'
import { Button } from '@/design-system/primitives/button'

/** A model another agent on this card has run on, offered for a retry. */
export type RetryModel = {
  value: string
  harness: string
  model: string
  label: string
}

/** The picker's value for "run on the same model as before". */
export const SAME_MODEL = ''

/** Causes a retry on the same model would most likely hit again. */
const MODEL_CAUSES = new Set(['model not available', 'out of quota'])

const modelValue = (harness: string | null | undefined, model: string) =>
  `${harness ?? ''}/${model}`

/**
 * Models to offer for a retry: the ones other agents on this card ran on,
 * live agents first, then the most recently active. The failed agents' own
 * model is left out here; the picker offers it as "Same model". A model
 * whose harness is not known is left out too, since it can't be asked for.
 */
export function retryModelOptions(
  failed: PresenceExecution[],
  pool: PresenceExecution[]
): RetryModel[] {
  const failedIds = new Set(failed.map((row) => row.id))
  const failedModels = new Set(
    failed.flatMap((row) =>
      row.modelKey ? [modelValue(row.harnessKey, row.modelKey)] : []
    )
  )
  const seen = new Map<string, RetryModel>()
  const ranked = pool
    .filter((row) => !failedIds.has(row.id) && row.modelKey && row.harnessKey)
    .sort(
      (a, b) =>
        Number(b.live) - Number(a.live) ||
        b.lastActivityAt - a.lastActivityAt ||
        a.id.localeCompare(b.id)
    )
  for (const row of ranked) {
    const value = modelValue(row.harnessKey, row.modelKey!)
    if (failedModels.has(value) || seen.has(value)) continue
    seen.set(value, {
      value,
      harness: row.harnessKey!,
      model: row.modelKey!,
      label: row.modelName ?? row.modelKey!,
    })
  }
  const options = [...seen.values()]
  // Two harnesses can run a model of the same name; say which is which.
  const labels = new Map<string, number>()
  for (const option of options)
    labels.set(option.label, (labels.get(option.label) ?? 0) + 1)
  return options.map((option) => {
    if ((labels.get(option.label) ?? 0) < 2) return option
    const harness = pool.find(
      (row) => row.harnessKey === option.harness
    )?.harnessName
    return harness
      ? { ...option, label: `${option.label} · ${harness}` }
      : option
  })
}

/** A model problem defaults to another model; anything else to the same one. */
export function defaultRetryModel(
  cause: string | null,
  options: RetryModel[]
): string {
  return cause && MODEL_CAUSES.has(cause) && options[0]
    ? options[0].value
    : SAME_MODEL
}

/** The failed agents' own model, when they all ran on one. */
function sameModelLabel(failed: PresenceExecution[]) {
  const names = new Set(
    failed.map((row) => row.modelName ?? row.modelKey ?? null)
  )
  const [only] = [...names]
  return names.size === 1 && only ? `Same model (${only})` : 'Same model'
}

type RetryState =
  | { kind: 'idle' }
  | { kind: 'busy' }
  | { kind: 'done'; text: string }
  | { kind: 'error'; text: string }

const ROW_BUTTON =
  'text-info hover:bg-filled focus-visible:outline-info -my-2.5 inline-flex min-h-11 shrink-0 items-center rounded-lg px-2 text-xs font-medium focus-visible:outline-2 disabled:opacity-50'

/**
 * Retry for failed launches: one press opens a model picker, a second starts
 * a fresh attempt at each failed task on the machine it first used. The new
 * attempts replace the failure rows as soon as they show up. Keyed on its
 * rows, so a new failure in the same group gets a fresh Retry.
 */
export function RetryLaunches(props: {
  rows: PresenceExecution[]
  pool: PresenceExecution[]
  cause: string | null
}) {
  return (
    <RetryControl key={props.rows.map((row) => row.id).join(' ')} {...props} />
  )
}

function RetryControl({
  rows,
  pool,
  cause,
}: {
  rows: PresenceExecution[]
  pool: PresenceExecution[]
  cause: string | null
}) {
  const id = useId()
  const options = retryModelOptions(rows, pool)
  const [open, setOpen] = useState(false)
  const [choice, setChoice] = useState(() => defaultRetryModel(cause, options))
  const [state, setState] = useState<RetryState>({ kind: 'idle' })
  // A second press after a partial failure only sends the ones that failed.
  const [startedIds, setStartedIds] = useState<string[]>([])
  const count = rows.length
  const remaining = count - startedIds.length
  const picked = options.find((option) => option.value === choice)

  async function retry() {
    setState({ kind: 'busy' })
    const left = rows.filter((row) => !startedIds.includes(row.id))
    const started: string[] = []
    let firstError: string | null = null
    for (const row of left) {
      const result = await deliveryClient.relaunchExecution(
        row.id,
        picked ? { harness: picked.harness, model: picked.model } : {}
      )
      if (result.error) firstError ??= result.error.message
      else started.push(row.id)
    }
    const all = [...startedIds, ...started]
    setStartedIds(all)
    const on = picked ? ` on ${picked.label}` : ''
    if (!firstError) {
      setOpen(false)
      setState({
        kind: 'done',
        text: count === 1 ? `Retrying${on}` : `Retrying ${count}${on}`,
      })
      return
    }
    setState({
      kind: 'error',
      text:
        all.length > 0
          ? `Retrying ${all.length} of ${count}. The rest did not start: ${firstError}`
          : firstError,
    })
  }

  if (state.kind === 'done')
    return (
      <span role="status" className="text-fg-muted shrink-0 text-xs">
        {state.text}
      </span>
    )

  return (
    <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
      {open ? (
        <>
          <label className="text-fg-muted flex items-center gap-1.5 text-xs">
            Run on
            <NativeSelect
              size="sm"
              value={choice}
              onChange={(event) => setChoice(event.target.value)}
              disabled={state.kind === 'busy'}
              aria-describedby={state.kind === 'error' ? id : undefined}
            >
              <option value={SAME_MODEL}>{sameModelLabel(rows)}</option>
              {options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </NativeSelect>
          </label>
          <Button
            variant={null}
            size={null}
            loading={state.kind === 'busy'}
            type="button"
            onClick={retry}

            className={ROW_BUTTON}
          >
            {remaining === 1 ? 'Start retry' : `Retry ${remaining}`}
          </Button>
          <button
            type="button"
            onClick={() => {
              setOpen(false)
              setState({ kind: 'idle' })
            }}
            disabled={state.kind === 'busy'}
            className={ROW_BUTTON}
          >
            Cancel
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={ROW_BUTTON}
          aria-label={
            count === 1 ? 'Retry this launch' : `Retry ${count} launches`
          }
        >
          Retry
        </button>
      )}
      {state.kind === 'error' ? (
        <p
          id={id}
          role="alert"
          className="text-bad basis-full text-end text-xs"
        >
          {state.text}
        </p>
      ) : null}
    </div>
  )
}
