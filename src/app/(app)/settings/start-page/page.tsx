import { HOME_DESTINATION_KEY } from '@876/projects/preferences'

import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import {
  loadHomeDestinations,
  readHomeDestination,
} from '@/lib/personalization/home-destination'
import {
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { Callout } from '@/design-system/data/callout'
import { NativeSelect } from '@/design-system/forms/native-select'
import { PostSubmitButton } from '@/design-system/primitives/post-submit-button'

export const metadata = { title: 'Start page' }

export default async function StartPageSettings({
  searchParams,
}: {
  searchParams?: Promise<{ error?: string }>
}) {
  await requireAppAccess({ module: 'projects', permission: 'projects.view' })
  const viewer = await requireProjectsContext()
  const { error } = (await searchParams) ?? {}
  const [options, stored] = await Promise.all([
    loadHomeDestinations(viewer),
    readHomeDestination(viewer),
  ])
  const choice =
    options.find((item) => item.value === stored?.data?.value)?.value ?? 'home'

  return (
    <section className="flex flex-col gap-4">
      <PageHeader>
        <PageTitle>Start page</PageTitle>
        <PageDescription>
          Choose what opens after sign-in. Links to specific pages still take
          you there.
        </PageDescription>
      </PageHeader>
      {error || !stored || stored.error ? (
        <Callout role="alert" tone="negative" label="Start page settings">
          {error ||
            stored?.error?.message ||
            'Your preference could not be loaded.'}
        </Callout>
      ) : null}
      <form
        method="post"
        action={`/api/preferences/${HOME_DESTINATION_KEY}`}
        className="flex max-w-md flex-col items-start gap-3"
      >
        <input type="hidden" name="scopeType" value="user" />
        <input type="hidden" name="scopeId" value={viewer.userId} />
        <input type="hidden" name="returnTo" value="/settings/start-page" />
        {stored?.data?.revision ? (
          <input
            type="hidden"
            name="expectedRevision"
            value={stored.data.revision}
          />
        ) : null}
        <label htmlFor="home-destination">After sign-in, open</label>
        <NativeSelect id="home-destination" name="value" defaultValue={choice}>
          {options.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </NativeSelect>
        <PostSubmitButton disabled={!stored || Boolean(stored.error)}>
          Save start page
        </PostSubmitButton>
      </form>
    </section>
  )
}
