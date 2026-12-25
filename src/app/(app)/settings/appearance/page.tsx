import {
  INTERFACE_FONT_SIZE_KEY,
  interfaceFontSizeSchema,
} from '@876/projects/preferences'
import { Callout } from '@/design-system/data/callout'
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
import {
  INTERFACE_FONT_SIZE_LABELS,
  readInterfaceFontSize,
} from '@/lib/personalization/interface-font-size'

export const metadata = { title: 'Appearance' }

export default async function AppearanceSettings({
  searchParams,
}: {
  searchParams?: Promise<{ error?: string }>
}) {
  await requireAppAccess({ module: 'projects', permission: 'projects.view' })
  const { orgId, userId } = await requireProjectsContext()
  const { error } = (await searchParams) ?? {}
  const saved = await readInterfaceFontSize(orgId, userId).catch(() => null)
  const message =
    error ||
    (!saved?.data
      ? 'Your font size could not be loaded. Try again before saving.'
      : null)

  return (
    <section className="flex flex-col gap-4">
      <PageHeader>
        <PageTitle>Appearance</PageTitle>
        <PageDescription>
          Choose a text size for your account in this workspace. It follows you
          across devices.
        </PageDescription>
      </PageHeader>
      {message ? (
        <Callout role="alert" tone="negative" label="Font size">
          {message}
        </Callout>
      ) : null}
      <form
        method="post"
        action={`/api/preferences/${INTERFACE_FONT_SIZE_KEY}`}
        className="flex max-w-md flex-col items-start gap-3"
      >
        <input type="hidden" name="scopeType" value="user" />
        <input type="hidden" name="scopeId" value={userId} />
        <input type="hidden" name="returnTo" value="/settings/appearance" />
        <input
          type="hidden"
          name="expectedRevision"
          value={saved?.data?.revision ?? 0}
        />
        <label htmlFor="interface-font-size" className="text-small font-medium">
          Interface font size
        </label>
        <NativeSelect
          id="interface-font-size"
          name="value"
          defaultValue={saved?.data?.value ?? 'standard'}
          disabled={!saved?.data}
        >
          {interfaceFontSizeSchema.options.map((value) => (
            <option key={value} value={value}>
              {INTERFACE_FONT_SIZE_LABELS[value]}
            </option>
          ))}
        </NativeSelect>
        <PostSubmitButton disabled={!saved?.data}>
          Save font size
        </PostSubmitButton>
      </form>
    </section>
  )
}
