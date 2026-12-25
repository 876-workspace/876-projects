import {
  CALENDAR_LANGUAGE_OPTIONS,
  DEFAULT_CALENDAR_PREFERENCES,
} from '@876/projects/preferences'
import { Callout } from '@/design-system/data/callout'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Input } from '@/design-system/forms/input'
import {
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { PostSubmitButton } from '@/design-system/primitives/post-submit-button'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { readCalendarPreferences } from '@/lib/personalization/calendar-preferences'
import { GuardedForm } from '@/design-system/adaptive/form/guarded-form'

export const metadata = { title: 'Calendar and locale' }

export default async function CalendarSettings({
  searchParams,
}: {
  searchParams?: Promise<{ error?: string; saved?: string }>
}) {
  await requireAppAccess({ module: 'calendar', permission: 'projects.view' })
  const { orgId, userId } = await requireProjectsContext()
  const { error, saved } = (await searchParams) ?? {}
  const stored = await readCalendarPreferences(orgId, userId).catch(() => null)
  const settings = stored?.data?.settings ?? DEFAULT_CALENDAR_PREFERENCES
  const timezoneOptions = ['UTC', ...Intl.supportedValuesOf('timeZone')]
  return (
    <section className="flex flex-col gap-4">
      <PageHeader>
        <PageTitle>Calendar and locale</PageTitle>
        <PageDescription>
          Choose how calendar dates and times appear in this workspace. Event
          times and invitations are not changed.
        </PageDescription>
      </PageHeader>
      {error || !stored?.data ? (
        <Callout role="alert" tone="negative" label="Calendar preferences">
          {error ?? 'Could not load your preferences.'}
        </Callout>
      ) : saved === 'yes' ? (
        <p role="status">Calendar preferences saved.</p>
      ) : null}
      <GuardedForm
        action="/api/calendar-preferences"
        method="post"
        className="grid max-w-lg gap-4"
      >
        <input
          type="hidden"
          name="revision"
          value={stored?.data?.revision ?? 0}
        />
        <label className="flex flex-col gap-1">
          First day of the week
          <NativeSelect
            name="weekStart"
            defaultValue={String(settings.weekStart)}
            disabled={!stored?.data}
          >
            {[
              'Sunday',
              'Monday',
              'Tuesday',
              'Wednesday',
              'Thursday',
              'Friday',
              'Saturday',
            ].map((day, index) => (
              <option key={day} value={index}>
                {day}
              </option>
            ))}
          </NativeSelect>
        </label>
        <label className="flex flex-col gap-1">
          Date and calendar language
          <NativeSelect
            name="locale"
            defaultValue={settings.locale}
            disabled={!stored?.data}
          >
            {Object.entries(CALENDAR_LANGUAGE_OPTIONS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </NativeSelect>
        </label>
        <label className="flex flex-col gap-1">
          Date format
          <NativeSelect
            name="dateStyle"
            defaultValue={settings.dateStyle}
            disabled={!stored?.data}
          >
            <option value="default">Calendar default</option>
            <option value="short">Short</option>
            <option value="long">Long</option>
            <option value="iso">Year-month-day (ISO)</option>
          </NativeSelect>
        </label>
        <label className="flex flex-col gap-1">
          Time format
          <NativeSelect
            name="hourCycle"
            defaultValue={settings.hourCycle}
            disabled={!stored?.data}
          >
            <option value="24">24-hour</option>
            <option value="12">12-hour</option>
          </NativeSelect>
        </label>
        <label className="flex flex-col gap-1">
          Time zone
          <Input
            name="timeZone"
            list="calendar-time-zones"
            defaultValue={settings.timeZone}
            maxLength={100}
            required
            disabled={!stored?.data}
          />
          <datalist id="calendar-time-zones">
            {timezoneOptions.map((zone) => (
              <option key={zone} value={zone} />
            ))}
          </datalist>
        </label>
        <PostSubmitButton
          className="justify-self-start"
          disabled={!stored?.data}
        >
          Save calendar preferences
        </PostSubmitButton>
      </GuardedForm>
    </section>
  )
}
