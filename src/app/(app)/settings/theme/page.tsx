import { DEFAULT_PERSONAL_THEME } from '@876/projects/preferences'
import { Callout } from '@/design-system/data/callout'
import { Input } from '@/design-system/forms/input'
import { NativeSelect } from '@/design-system/forms/native-select'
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
import { readPersonalTheme } from '@/lib/personalization/personal-theme'
import { GuardedForm } from '@/design-system/adaptive/form/guarded-form'

export const metadata = { title: 'Color theme' }

export default async function ThemeSettings({
  searchParams,
}: {
  searchParams?: Promise<{ error?: string; saved?: string }>
}) {
  await requireAppAccess({ module: 'projects', permission: 'projects.view' })
  const { orgId, userId } = await requireProjectsContext()
  const { error, saved } = (await searchParams) ?? {}
  const stored = await readPersonalTheme(orgId, userId).catch(() => null)
  const theme = stored?.data?.value ?? DEFAULT_PERSONAL_THEME
  return (
    <section className="flex flex-col gap-4">
      <PageHeader>
        <PageTitle>Color theme</PageTitle>
        <PageDescription>
          Save a theme for your account in this workspace. A custom accent does
          not change status colors.
        </PageDescription>
      </PageHeader>
      {error || !stored?.data ? (
        <Callout role="alert" tone="negative" label="Color theme">
          {error ?? 'Could not load your theme preference.'}
        </Callout>
      ) : saved === 'yes' ? (
        <p role="status">Theme saved.</p>
      ) : null}
      <GuardedForm
        action="/api/personal-theme"
        method="post"
        className="grid max-w-lg gap-4"
      >
        <input type="hidden" name="workspaceId" value={orgId} />
        <input
          type="hidden"
          name="revision"
          value={stored?.data?.revision ?? 0}
        />
        <label className="flex flex-col gap-1">
          Theme
          <NativeSelect
            name="mode"
            defaultValue={theme.mode}
            disabled={!stored?.data}
          >
            <option value="system">Follow system</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
            <option value="custom">Custom accent</option>
          </NativeSelect>
        </label>
        <label className="flex flex-col gap-1">
          Custom theme background
          <NativeSelect
            name="base"
            defaultValue={theme.mode === 'custom' ? theme.base : 'system'}
            disabled={!stored?.data}
          >
            <option value="system">Follow system</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </NativeSelect>
        </label>
        <label className="flex flex-col gap-1">
          Custom accent color
          <Input
            name="accent"
            type="color"
            defaultValue={theme.mode === 'custom' ? theme.accent : '#4f46e5'}
            disabled={!stored?.data}
          />
        </label>
        <PostSubmitButton
          className="justify-self-start"
          disabled={!stored?.data}
        >
          Save theme
        </PostSubmitButton>
      </GuardedForm>
    </section>
  )
}
