'use client'

import { useState, useTransition } from 'react'

import { AppError } from '@/components/ui/components/app-error'
import { Badge } from '@/components/ui/components/badge'
import { Button } from '@/components/ui/components/button'
import { FormRow } from '@/components/ui/components/form-row'
import { Input } from '@/components/ui/components/input'
import {
  NativeSelect,
  NativeSelectOption,
} from '@/components/ui/components/native-select'
import { SearchableSelect } from '@/components/ui/components/searchable-select'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

export const EMPLOYMENT_TYPES = [
  { value: 'full-time', label: 'Full-time' },
  { value: 'part-time', label: 'Part-time' },
  { value: 'contractor', label: 'Contractor' },
  { value: 'temporary', label: 'Temporary' },
  { value: 'intern', label: 'Intern' },
  { value: 'seasonal', label: 'Seasonal' },
  { value: 'other', label: 'Other' },
] as const

export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number]['value']

/** Directory-safe job information for one organization member. */
export type WorkProfileValue = {
  employeeNumber: string | null
  departmentId: string | null
  positionId: string | null
  jobTitle: string | null
  managerMembershipId: string | null
  employmentType: EmploymentType | null
  /** Unix seconds. */
  hireDate: number | null
  locationId: string | null
  workLocationText: string | null
}

export type WorkProfileMode =
  'editable' | 'read-only' | 'hidden' | 'managed-by-hr'

export type WorkProfileOption = { value: string; label: string }

export type WorkProfileSaveError = { code: string; message: string }

type Props = {
  value: WorkProfileValue | null
  mode: WorkProfileMode
  departments: readonly WorkProfileOption[]
  positions: readonly WorkProfileOption[]
  locations: readonly WorkProfileOption[]
  managers: readonly WorkProfileOption[]
  /** Required in `editable` mode. Resolves to the saved error, or null. */
  onSave?: (value: WorkProfileValue) => Promise<WorkProfileSaveError | null>
}

export const EMPTY_WORK_PROFILE: WorkProfileValue = {
  employeeNumber: null,
  departmentId: null,
  positionId: null,
  jobTitle: null,
  managerMembershipId: null,
  employmentType: null,
  hireDate: null,
  locationId: null,
  workLocationText: null,
}

/** The directory fields of a Core work profile, as every host reads them from the API. */
export type WorkProfileSource = {
  employee_number: string | null
  department_id: string | null
  position_id: string | null
  job_title: string | null
  manager_membership_id: string | null
  employment_type: EmploymentType | null
  start_date: number | null
  location_id: string | null
  work_location_text: string | null
  managed_by: 'enterprise' | 'hr'
}

/** Maps a Core work profile onto the component value. Hire date is `start_date`. */
export function toWorkProfileValue(
  profile: WorkProfileSource | null
): WorkProfileValue | null {
  if (!profile) return null

  return {
    employeeNumber: profile.employee_number,
    departmentId: profile.department_id,
    positionId: profile.position_id,
    jobTitle: profile.job_title,
    managerMembershipId: profile.manager_membership_id,
    employmentType: profile.employment_type,
    hireDate: profile.start_date,
    locationId: profile.location_id,
    workLocationText: profile.work_location_text,
  }
}

/** Read-only unless the viewer may edit directory data; HR ownership always wins. */
export function workProfileMode(
  profile: Pick<WorkProfileSource, 'managed_by'> | null,
  canEdit: boolean
): WorkProfileMode {
  if (profile?.managed_by === 'hr') return 'managed-by-hr'
  return canEdit ? 'editable' : 'read-only'
}

export function OrganizationMemberWorkProfile({
  value,
  mode,
  departments,
  positions,
  locations,
  managers,
  onSave,
}: Props) {
  if (mode === 'hidden') return null

  const profile = value ?? EMPTY_WORK_PROFILE
  if (mode === 'editable' && onSave)
    return (
      <WorkProfileForm
        value={profile}
        departments={departments}
        positions={positions}
        locations={locations}
        managers={managers}
        onSave={onSave}
      />
    )

  return (
    <section aria-label="Work profile" className="ds-card p-5">
      {mode === 'managed-by-hr' ? (
        <div className="mb-4">
          <Badge variant="outline">Managed by 876 HR</Badge>
        </div>
      ) : null}
      <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
        <Fact label="Employee number" value={profile.employeeNumber} />
        <Fact
          label="Department"
          value={labelOf(departments, profile.departmentId)}
        />
        <Fact label="Position" value={labelOf(positions, profile.positionId)} />
        <Fact label="Job title" value={profile.jobTitle} />
        <Fact
          label="Manager"
          value={labelOf(managers, profile.managerMembershipId)}
        />
        <Fact
          label="Employment type"
          value={labelOf(EMPLOYMENT_TYPES, profile.employmentType)}
        />
        <Fact label="Hire date" value={formatDate(profile.hireDate)} />
        <Fact
          label="Work location"
          value={
            labelOf(locations, profile.locationId) ?? profile.workLocationText
          }
        />
      </dl>
    </section>
  )
}

function WorkProfileForm({
  value,
  departments,
  positions,
  locations,
  managers,
  onSave,
}: {
  value: WorkProfileValue
  departments: readonly WorkProfileOption[]
  positions: readonly WorkProfileOption[]
  locations: readonly WorkProfileOption[]
  managers: readonly WorkProfileOption[]
  onSave: (value: WorkProfileValue) => Promise<WorkProfileSaveError | null>
}) {
  const unsaved = useUnsavedChanges()
  const [draft, setDraft] = useState(value)
  const [error, setError] = useState<WorkProfileSaveError | null>(null)
  const [isPending, startTransition] = useTransition()

  function set<K extends keyof WorkProfileValue>(
    key: K,
    next: WorkProfileValue[K]
  ) {
    setDraft((current) => ({ ...current, [key]: next }))
  }

  function text(input: string): string | null {
    const trimmed = input.trim()
    return trimmed === '' ? null : trimmed
  }

  function submit(event: React.FormEvent) {
    event.preventDefault()
    if (isPending) return

    setError(null)
    startTransition(async () => {
      const failure = await onSave(draft)
      if (!failure) unsaved.markClean()
      setError(failure)
    })
  }

  return (
    <form
      {...unsaved.formProps}
      aria-label="Work profile"
      onSubmit={submit}
      className="ds-card space-y-5 p-5"
    >
      {unsaved.prompt}
      {error ? <AppError error={error} variant="banner" /> : null}

      <FormRow htmlFor="wp-employee-number" label="Employee number">
        <Input
          id="wp-employee-number"
          className="max-w-48 font-mono"
          value={draft.employeeNumber ?? ''}
          disabled={isPending}
          onChange={(e) => set('employeeNumber', text(e.target.value))}
        />
      </FormRow>

      <FormRow htmlFor="wp-department" label="Department">
        <SearchableSelect
          id="wp-department"
          options={withNone(departments)}
          value={draft.departmentId ?? ''}
          onValueChange={(next) => set('departmentId', next || null)}
          disabled={isPending}
        />
      </FormRow>

      <FormRow htmlFor="wp-position" label="Position">
        <SearchableSelect
          id="wp-position"
          options={withNone(positions)}
          value={draft.positionId ?? ''}
          onValueChange={(next) => set('positionId', next || null)}
          disabled={isPending}
        />
      </FormRow>

      <FormRow htmlFor="wp-job-title" label="Job title">
        <Input
          id="wp-job-title"
          value={draft.jobTitle ?? ''}
          disabled={isPending}
          onChange={(e) => set('jobTitle', text(e.target.value))}
        />
      </FormRow>

      <FormRow htmlFor="wp-manager" label="Manager">
        <SearchableSelect
          id="wp-manager"
          options={withNone(managers)}
          value={draft.managerMembershipId ?? ''}
          onValueChange={(next) => set('managerMembershipId', next || null)}
          disabled={isPending}
        />
      </FormRow>

      <FormRow htmlFor="wp-employment-type" label="Employment type">
        <NativeSelect
          id="wp-employment-type"
          className="w-full max-w-64"
          value={draft.employmentType ?? ''}
          disabled={isPending}
          onChange={(e) =>
            set(
              'employmentType',
              (e.target.value || null) as EmploymentType | null
            )
          }
        >
          <NativeSelectOption value="">—</NativeSelectOption>
          {EMPLOYMENT_TYPES.map((type) => (
            <NativeSelectOption key={type.value} value={type.value}>
              {type.label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </FormRow>

      <FormRow htmlFor="wp-hire-date" label="Hire date">
        <Input
          id="wp-hire-date"
          type="date"
          className="max-w-48"
          value={toDateInput(draft.hireDate)}
          disabled={isPending}
          onChange={(e) => set('hireDate', fromDateInput(e.target.value))}
        />
      </FormRow>

      <FormRow
        htmlFor="wp-location"
        label="Work location"
        hint="Pick a location, or describe one that is not listed."
      >
        <div className="space-y-2">
          <SearchableSelect
            id="wp-location"
            options={withNone(locations)}
            value={draft.locationId ?? ''}
            onValueChange={(next) => set('locationId', next || null)}
            disabled={isPending}
          />
          {draft.locationId ? null : (
            <Input
              aria-label="Work location description"
              placeholder="Remote, client site…"
              value={draft.workLocationText ?? ''}
              disabled={isPending}
              onChange={(e) => set('workLocationText', text(e.target.value))}
            />
          )}
        </div>
      </FormRow>

      <div className="flex justify-end">
        <Button type="submit" loading={isPending}>
          Save
        </Button>
      </div>
    </form>
  )
}

function Fact({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="text-muted-foreground text-xs font-medium">{label}</dt>
      <dd className="mt-0.5 text-sm">
        {value ?? <span className="text-muted-foreground">—</span>}
      </dd>
    </div>
  )
}

function withNone(options: readonly WorkProfileOption[]): WorkProfileOption[] {
  return [{ value: '', label: '—' }, ...options]
}

function labelOf(
  options: readonly WorkProfileOption[],
  value: string | null
): string | null {
  if (!value) return null
  return options.find((option) => option.value === value)?.label ?? null
}

function formatDate(unixSeconds: number | null): string | null {
  if (unixSeconds === null) return null
  return new Date(unixSeconds * 1000).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
}

function toDateInput(unixSeconds: number | null): string {
  if (unixSeconds === null) return ''
  return new Date(unixSeconds * 1000).toISOString().slice(0, 10)
}

function fromDateInput(input: string): number | null {
  if (!input) return null
  const ms = Date.parse(`${input}T00:00:00Z`)
  return Number.isNaN(ms) ? null : ms / 1000
}
