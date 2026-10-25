'use client'

import type { MemberCapacity } from '@876/projects'
import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { ProjectsFormRow } from '@/design-system/forms/projects-form-row'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsSectionHeading } from '@/design-system/primitives/projects-section-heading'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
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

    router.push('/settings/capacity')
  }

  return (
    <form
      onSubmit={onSubmit}
      className="flex max-w-3xl flex-col gap-5"
      aria-label={editing ? 'Edit capacity' : 'New capacity'}
    >
      {error ? (
        <ProjectsNotice
          title="The capacity could not be saved"
          description={error.message}
        />
      ) : null}

      <ProjectsCard className="flex flex-col gap-5">
        <ProjectsSectionHeading
          title={editing ? 'Edit capacity' : 'New capacity'}
        />
        {editing ? (
          <ProjectsFormRow label="Member">
            <p className="text-fg text-small py-1.5 font-medium">
              {memberLabel}
            </p>
          </ProjectsFormRow>
        ) : (
          <ProjectsFormRow label="Member" htmlFor="capacity-member" required>
            <ProjectsNativeSelect
              id="capacity-member"
              value={userId}
              onChange={(event) => setUserId(event.target.value)}
              className="w-full"
            >
              <option value="">Choose a member</option>
              {members.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.label}
                </option>
              ))}
            </ProjectsNativeSelect>
          </ProjectsFormRow>
        )}

        <ProjectsFormRow
          label="Hours per week"
          htmlFor="capacity-hours"
          required
        >
          <ProjectsInput
            id="capacity-hours"
            value={hours}
            onChange={(event) => setHours(event.target.value)}
            placeholder="40"
            inputMode="decimal"
          />
        </ProjectsFormRow>

        <div className="grid gap-5 sm:grid-cols-2">
          <ProjectsFormRow
            label="Effective from"
            htmlFor="capacity-from"
            required
          >
            <ProjectsInput
              id="capacity-from"
              type="date"
              value={effectiveFrom}
              onChange={(event) => setEffectiveFrom(event.target.value)}
            />
          </ProjectsFormRow>
          <ProjectsFormRow label="Effective to" htmlFor="capacity-to">
            <ProjectsInput
              id="capacity-to"
              type="date"
              value={effectiveTo}
              onChange={(event) => setEffectiveTo(event.target.value)}
            />
          </ProjectsFormRow>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <ProjectsButton
            type="button"
            variant="secondary"
            onClick={() => router.back()}
            disabled={pending}
          >
            Cancel
          </ProjectsButton>
          <ProjectsButton type="submit" disabled={pending}>
            {pending ? 'Saving…' : editing ? 'Save' : 'Add'}
          </ProjectsButton>
        </div>
      </ProjectsCard>
    </form>
  )
}
