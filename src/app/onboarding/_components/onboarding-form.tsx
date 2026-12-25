'use client'
import Link from 'next/link'
import {
  PREFERENCE_PROFILES,
  preferenceProfileKeySchema,
  type PreferenceProfileKey,
} from '@876/projects/preferences'
import { useRouter } from 'next/navigation'
import { useRef, useState } from 'react'

import { client } from '@/lib/client'
import { Label } from '@/design-system/forms/label'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Input } from '@/design-system/forms/input'
import { PageTitle } from '@/design-system/layout/page'
import { Button } from '@/design-system/primitives/button'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

export function OnboardingForm({
  existingOrgName,
  createNew = false,
}: {
  existingOrgName?: string
  createNew?: boolean
}) {
  const unsaved = useUnsavedChanges()
  const router = useRouter()
  const [name, setName] = useState('')
  const attempt = useRef<{ name: string; id: string } | null>(null)
  const [profile, setProfile] = useState<PreferenceProfileKey | ''>('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return
    if (!existingOrgName && !name.trim()) return

    setSubmitting(true)
    setError(null)

    const trimmedName = name.trim()
    if (createNew && attempt.current?.name !== trimmedName)
      attempt.current = { name: trimmedName, id: crypto.randomUUID() }
    const result = await client.onboarding.createOrganization(
      createNew && attempt.current
        ? {
            name: trimmedName,
            action: 'create-new',
            requestId: attempt.current.id,
            ...(profile ? { preferenceProfile: profile } : {}),
          }
        : existingOrgName
          ? {}
          : {
              name: trimmedName,
              ...(profile ? { preferenceProfile: profile } : {}),
            }
    )

    if (result.error) {
      setError(result.error.message)
      setSubmitting(false)
      return
    }

    if (createNew) {
      unsaved.markClean()
      window.location.assign('/')
    } else {
      unsaved.markClean()
      router.replace('/')
      router.refresh()
    }
  }

  const Frame = createNew ? 'section' : 'main'
  return (
    <Frame
      className={
        createNew
          ? 'mx-auto flex w-full max-w-lg items-center px-4 py-10'
          : 'mx-auto flex min-h-screen w-full max-w-lg items-center px-4 py-10'
      }
    >
      <form
        {...unsaved.formProps}
        onSubmit={handleSubmit}
        className="border-line bg-raised flex w-full flex-col gap-5 rounded-[18px] border p-6"
      >
        {unsaved.prompt}
        <div>
          <PageTitle>
            {createNew
              ? 'Create a workspace'
              : existingOrgName
                ? 'Add 876 Projects'
                : 'Set up your organization'}
          </PageTitle>
          <p className="text-fg-muted text-small mt-1">
            {createNew
              ? 'Create a separate organization and switch to its Projects workspace.'
              : existingOrgName
                ? `Turn on 876 Projects for ${existingOrgName}.`
                : 'Name the organization that will own this Projects workspace.'}
          </p>
        </div>

        {existingOrgName ? null : (
          <div>
            <Label htmlFor="organization-name">Organization name</Label>
            <Input
              id="organization-name"
              name="name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Acme Trading Ltd"
              autoComplete="organization"
              maxLength={120}
              required
              autoFocus
            />
          </div>
        )}

        {existingOrgName ? null : (
          <div>
            <Label htmlFor="projects-profile">Projects preferences</Label>
            <NativeSelect
              id="projects-profile"
              value={profile}
              onChange={(event) => {
                const parsed = preferenceProfileKeySchema.safeParse(
                  event.currentTarget.value
                )
                setProfile(parsed.success ? parsed.data : '')
              }}
            >
              <option value="">Workspace default</option>
              {PREFERENCE_PROFILES.map((option) => (
                <option key={option.key} value={option.key}>
                  {option.name}
                </option>
              ))}
            </NativeSelect>
          </div>
        )}

        {error ? (
          <p role="alert" className="text-bad text-small">
            {error}
          </p>
        ) : null}

        <Button
          type="submit"
          className="w-full"
          loading={submitting}
          disabled={!existingOrgName && !name.trim()}
        >
          {existingOrgName
            ? 'Add 876 Projects'
            : createNew
              ? 'Create workspace'
              : 'Continue'}
        </Button>
        {createNew ? (
          <Link
            href="/"
            className="text-fg-muted text-small text-center underline"
          >
            Back to current workspace
          </Link>
        ) : null}
      </form>
    </Frame>
  )
}
