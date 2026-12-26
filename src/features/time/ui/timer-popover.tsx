'use client'

import { useState } from 'react'

import { Button } from '@/components/ui/components/button'
import { FormRow } from '@/components/ui/components/form-row'
import { Input } from '@/components/ui/components/input'
import {
  NativeSelect,
  NativeSelectOption,
} from '@/components/ui/components/native-select'
import { Textarea } from '@/components/ui/components/textarea'

import { formatElapsedTick } from './duration.js'
import type { RunningTimer } from './timer-control.js'
import type { ContextOption } from './shared.js'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

export type TimerStartDetails = {
  contextValue: string | null
  note: string | null
}

export type TimerPopoverProps = {
  timer: RunningTimer | null
  elapsedSeconds: number
  contextOptions: readonly ContextOption[]
  onStart: (details: TimerStartDetails) => void
  onStop: () => void
  onDiscard: () => void
  onSaveDetails?: (details: TimerStartDetails) => void
}

/**
 * Timer detail panel. The host drops this inside its own popover shell next
 * to the persistent `TimerControl`. Shows running details with optional
 * context/note editing plus Stop/Discard, or a start form when idle. Context
 * stays optional in both directions.
 */
export function TimerPopover({
  timer,
  elapsedSeconds,
  contextOptions,
  onStart,
  onStop,
  onDiscard,
  onSaveDetails,
}: TimerPopoverProps) {
  const unsaved = useUnsavedChanges()
  const [contextValue, setContextValue] = useState('')
  const [note, setNote] = useState(timer?.note ?? '')

  if (!timer) {
    return (
      <form
        {...unsaved.formProps}
        aria-label="Start timer"
        className="flex w-72 flex-col gap-3 p-1"
        onSubmit={(event) => {
          event.preventDefault()
          onStart({
            contextValue: contextValue === '' ? null : contextValue,
            note: note.trim() === '' ? null : note.trim(),
          })
          unsaved.markClean()
        }}
      >
        {unsaved.prompt}
        <FormRow htmlFor="timer-popover-context" label="Context">
          <NativeSelect
            id="timer-popover-context"
            value={contextValue}
            onChange={(event) => {
              console.log('CONTEXT CHANGE', event.target.value)
              setContextValue(event.target.value)
            }}
          >
            <NativeSelectOption value="">No context</NativeSelectOption>
            {contextOptions.map((option) => (
              <NativeSelectOption key={option.value} value={option.value}>
                {option.group
                  ? `${option.group} · ${option.label}`
                  : option.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </FormRow>
        <FormRow htmlFor="timer-popover-note" label="Note">
          <Textarea
            id="timer-popover-note"
            value={note}
            rows={2}
            onChange={(event) => setNote(event.target.value)}
          />
        </FormRow>
        <Button type="submit">Start timer</Button>
      </form>
    )
  }

  return (
    <div className="flex w-72 flex-col gap-3 p-1">
      <div className="flex items-baseline justify-between gap-2">
        <span className="truncate text-sm font-medium">
          {timer.contextLabel?.trim() ? timer.contextLabel : 'Timer running'}
        </span>
        <span aria-hidden className="text-sm tabular-nums">
          {formatElapsedTick(elapsedSeconds)}
        </span>
      </div>
      <FormRow htmlFor="timer-popover-edit-context" label="Context">
        <NativeSelect
          id="timer-popover-edit-context"
          value={contextValue}
          onChange={(event) => setContextValue(event.target.value)}
        >
          <NativeSelectOption value="">No context</NativeSelectOption>
          {contextOptions.map((option) => (
            <NativeSelectOption key={option.value} value={option.value}>
              {option.group
                ? `${option.group} · ${option.label}`
                : option.label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </FormRow>
      <FormRow htmlFor="timer-popover-edit-note" label="Note">
        <Input
          id="timer-popover-edit-note"
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </FormRow>
      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onStop}>
          Stop
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onDiscard}>
          Discard
        </Button>
        {onSaveDetails ? (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() =>
              onSaveDetails({
                contextValue: contextValue === '' ? null : contextValue,
                note: note.trim() === '' ? null : note.trim(),
              })
            }
          >
            Save
          </Button>
        ) : null}
      </div>
    </div>
  )
}
