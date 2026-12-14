'use client'
import {
  PREFERENCE_PROFILES,
  preferenceProfileKeySchema,
  type PreferenceProfileKey,
} from '@876/projects/preferences'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { client } from '@/lib/client'
import { Label } from '@/design-system/forms/label'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Input } from '@/design-system/forms/input'
import { PageTitle } from '@/design-system/layout/page'
import { Button } from '@/design-system/primitives/button'

export function OnboardingForm({
  existingOrgName,
}: {
  existingOrgName?: string
}) {
  const router = useRouter()
  const [name, setName] = useState('')
  const [profile, setProfile] = useState<PreferenceProfileKey | ''>('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return
    if (!existingOrgName && !name.trim()) return

    setSubmitting(true)
    setError(null)

    const result = await client.onboarding.createOrganization(
      existingOrgName
        ? {}
        : {
            name: name.trim(),
            ...(profile ? { preferenceProfile: profile } : {}),
          }
    )

    if (result.error) {
      setError(result.error.message)
      setSubmitting(false)
      return
    }

    router.replace('/')
    router.refresh()
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-lg items-center px-4 py-10">
      <form
        onSubmit={handleSubmit}
        className="border-line bg-raised flex w-full flex-col gap-5 rounded-[18px] border p-6"
      >
        <div>
          <PageTitle>
            {existingOrgName ? 'Add 876 Projects' : 'Set up your organization'}
          </PageTitle>
          <p className="text-fg-muted text-small mt-1">
            {existingOrgName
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
          disabled={submitting || (!existingOrgName && !name.trim())}
        >
          {submitting
            ? 'Setting up…'
            : existingOrgName
              ? 'Add 876 Projects'
              : 'Continue'}
        </Button>
      </form>
    </main>
  )
}
