'use client'

import type { MemberCapacity } from '@876/projects'
import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import { reportsClient } from '@/lib/client/reports'
import { formatDateInput } from '@/lib/date-input'
import {
  formatMinutesAsHours,
  parseDateInput,
  parseHoursToMinutes,
} from '../capacity-input.js'

import type { CapacityMemberOption } from '@/types/reporting'
import { Callout } from '@/design-system/data/callout'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { FormRow } from '@/design-system/forms/form-row'
import { Input } from '@/design-system/forms/input'
import { Button } from '@/design-system/primitives/button'
import { RecordSelect } from '@/features/pickers/record-select'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

type Props =
  | { mode: 'create'; members: CapacityMemberOption[]; capacity?: never }
  | { mode: 'edit'; members: CapacityMemberOption[]; capacity: MemberCapacity }

const HOURS_ERROR: ClientAppError = {
  code: 'projects/capacity-invalid-hours',
  message: 'Enter hours per week, up to 168.',
}

const START_ERROR: ClientAppError = {
  code: 'projects/capacity-invalid-start',
  message: 'Enter the date this capacity starts.',
}

const END_ERROR: ClientAppError = {
  code: 'projects/capacity-invalid-end',
  message: 'Enter a valid date for when this capacity ends.',
}

const RANGE_ERROR: ClientAppError = {
  code: 'projects/capacity-invalid-range',
  message: 'The end date must be after the start date.',
}

function todayInput(): string {
  return formatDateInput(Math.floor(Date.now() / 1000))
}

export function CapacityForm(props: Props) {
  const unsaved = useUnsavedChanges()
  const router = useRouter()
  const editing = props.mode === 'edit'
  const record = props.mode === 'edit' ? props.capacity : null
  const { members } = props

  const [userId, setUserId] = useState(record?.userId ?? '')
  const [hours, setHours] = useState(
    formatMinutesAsHours(record?.minutesPerWeek)
  )
  const [effectiveFrom, setEffectiveFrom] = useState(
    record ? formatDateInput(record.effectiveFrom) : todayInput()
  )
  const [effectiveTo, setEffectiveTo] = useState(
    formatDateInput(record?.effectiveTo ?? null)
  )
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<ClientAppError | null>(null)

  const memberLabel =
    record === null
      ? ''
      : (members.find((member) => member.id === record.userId)?.label ??
        record.userId)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return

    if (!editing && userId === '') {
      setError({
        code: 'projects/capacity-invalid-member',
        message: 'Choose the member this capacity applies to.',
      })
      return
    }

    const minutesPerWeek = parseHoursToMinutes(hours)
    if (minutesPerWeek === null) {
      setError(HOURS_ERROR)
      return
    }

    const start = parseDateInput(effectiveFrom)
    if (start === null) {
      setError(START_ERROR)
      return
    }

    const end = effectiveTo === '' ? null : parseDateInput(effectiveTo)
    if (end === null && effectiveTo !== '') {
      setError(END_ERROR)
      return
    }
    if (end !== null && end <= start) {
      setError(RANGE_ERROR)
      return
    }

    setPending(true)
    setError(null)

    const result =
      props.mode === 'edit'
        ? await reportsClient.updateCapacity(props.capacity.id, {
            minutesPerWeek,
            effectiveFrom: start,
            effectiveTo: end,
          })
        : await reportsClient.createCapacity({
            userId,
            minutesPerWeek,
            effectiveFrom: start,
            effectiveTo: end,
          })

    setPending(false)
    if (result.error || !result.data) {
      setError(
        result.error ?? {
          code: 'projects/capacity-save-failed',
          message: 'The capacity could not be saved.',
        }
      )
      return
    }

    unsaved.markClean()
    router.push('/settings/capacity')
  }

  return (
    <form
      {...unsaved.formProps}
      onSubmit={onSubmit}
      className="flex max-w-3xl flex-col gap-5"
      aria-label={editing ? 'Edit capacity' : 'New capacity'}
    >
      {unsaved.prompt}
      {error ? (
        <Callout
          tone="negative"
          role="alert"
          label="The capacity could not be saved"
        >
          {error.message}
        </Callout>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            {editing ? 'Edit capacity' : 'New capacity'}
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          {editing ? (
            <FormRow label="Member">
              <p className="text-fg text-small py-1.5 font-medium">
                {memberLabel}
              </p>
            </FormRow>
          ) : (
            <FormRow label="Member" htmlFor="capacity-member" required>
              <RecordSelect
                kind="person"
                id="capacity-member"
                value={userId}
                onValueChange={(next) => setUserId(next)}
                options={members.map((item) => ({
                  value: item.id,
                  name: item.label,
                }))}
                placeholder="Choose a member"
              />
            </FormRow>
          )}

          <FormRow label="Hours per week" htmlFor="capacity-hours" required>
            <Input
              id="capacity-hours"
              value={hours}
              onChange={(event) => setHours(event.target.value)}
              placeholder="40"
              inputMode="decimal"
            />
          </FormRow>

          <div className="grid gap-5 sm:grid-cols-2">
            <FormRow label="Effective from" htmlFor="capacity-from" required>
              <Input
                id="capacity-from"
                type="date"
                value={effectiveFrom}
                onChange={(event) => setEffectiveFrom(event.target.value)}
              />
            </FormRow>
            <FormRow label="Effective to" htmlFor="capacity-to">
              <Input
                id="capacity-to"
                type="date"
                value={effectiveTo}
                onChange={(event) => setEffectiveTo(event.target.value)}
              />
            </FormRow>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => unsaved.requestLeave(() => router.back())}
              disabled={pending}
            >
              Cancel
            </Button>
            <Button type="submit" loading={pending}>
              {editing ? 'Save' : 'Add'}
            </Button>
          </div>
        </CardContent>
      </Card>
    </form>
  )
}
