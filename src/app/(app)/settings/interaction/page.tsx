import { DEFAULT_INTERACTION_PREFERENCES } from '@876/projects/preferences'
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
import { readInteractionPreferences } from '@/lib/personalization/interaction-preferences'
import { GuardedForm } from '@/design-system/adaptive/form/guarded-form'

export const metadata = { title: 'Keyboard and comments' }

export default async function InteractionSettings({
  searchParams,
}: {
  searchParams?: Promise<{ error?: string; saved?: string }>
}) {
  await requireAppAccess({ module: 'projects', permission: 'projects.view' })
  const { orgId, userId } = await requireProjectsContext()
  const { error, saved } = (await searchParams) ?? {}
  const stored = await readInteractionPreferences(orgId, userId).catch(
    () => null
  )
  const settings = stored?.data?.settings ?? DEFAULT_INTERACTION_PREFERENCES
  return (
    <section className="flex flex-col gap-4">
      <PageHeader>
        <PageTitle>Keyboard and comments</PageTitle>
        <PageDescription>
          Set your Projects shortcuts and how you write and read Issue and Goal
          comments.
        </PageDescription>
      </PageHeader>
      {error || !stored?.data ? (
        <Callout role="alert" tone="negative" label="Keyboard and comments">
          {error ?? 'Could not load your preferences.'}
        </Callout>
      ) : saved === 'yes' ? (
        <p role="status">Preferences saved.</p>
      ) : null}
      <GuardedForm
        action="/api/interaction-preferences"
        method="post"
        className="grid max-w-lg gap-4"
      >
        <input
          type="hidden"
          name="revision"
          value={stored?.data?.revision ?? 0}
        />
        <label className="flex flex-col gap-1">
          Projects single-key shortcuts
          <NativeSelect
            name="shortcuts"
            defaultValue={settings.shortcuts ? 'on' : 'off'}
            disabled={!stored?.data}
          >
            <option value="on">On</option>
            <option value="off">Off</option>
          </NativeSelect>
        </label>
        <label className="flex flex-col gap-1">
          AI usage ring in the header
          <NativeSelect
            name="usageRing"
            defaultValue={settings.usageRing ? 'on' : 'off'}
            disabled={!stored?.data}
          >
            <option value="on">Show</option>
            <option value="off">Hide</option>
          </NativeSelect>
        </label>
        <label className="flex flex-col gap-1">
          Send a comment
          <NativeSelect
            name="commentSend"
            defaultValue={settings.commentSend}
            disabled={!stored?.data}
          >
            <option value="button">Comment button only</option>
            <option value="enter">
              Enter sends; Shift+Enter makes a new line
            </option>
            <option value="modifier">Ctrl+Enter or Command+Enter sends</option>
          </NativeSelect>
        </label>
        <label className="flex flex-col gap-1">
          Comment links
          <NativeSelect
            name="commentLinks"
            defaultValue={settings.commentLinks}
            disabled={!stored?.data}
          >
            <option value="standard">Standard</option>
            <option value="underlined">Always underline links</option>
          </NativeSelect>
        </label>
        <label className="flex flex-col gap-1">
          Comment text cursor
          <NativeSelect
            name="commentCaret"
            defaultValue={settings.commentCaret}
            disabled={!stored?.data}
          >
            <option value="standard">Standard</option>
            <option value="emphasized">Use the accent color</option>
          </NativeSelect>
        </label>
        <PostSubmitButton
          className="justify-self-start"
          disabled={!stored?.data}
        >
          Save preferences
        </PostSubmitButton>
      </GuardedForm>
    </section>
  )
}
