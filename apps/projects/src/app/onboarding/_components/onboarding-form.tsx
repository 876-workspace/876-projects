'use client'

import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsFieldLabel } from '@/design-system/primitives/projects-field-label'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { client } from '@/lib/client'

export function OnboardingForm({
  existingOrgName,
}: {
  existingOrgName?: string
}) {
  const router = useRouter()
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return
    if (!existingOrgName && !name.trim()) return

    setSubmitting(true)
    setError(null)

    const result = await client.onboarding.createOrganization(
      existingOrgName ? {} : { name: name.trim() }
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
        className="border-line bg-surface flex w-full flex-col gap-5 rounded-[18px] border p-6"
      >
        <div>
          <h1 className="projects-page-title">
            {existingOrgName ? 'Add 876 Projects' : 'Set up your organization'}
          </h1>
          <p className="text-fg-muted mt-1 text-[12.5px]">
            {existingOrgName
              ? `Turn on 876 Projects for ${existingOrgName}.`
              : 'Name the organization that will own this Projects workspace.'}
          </p>
        </div>

        {existingOrgName ? null : (
          <div>
            <ProjectsFieldLabel htmlFor="organization-name">
              Organization name
            </ProjectsFieldLabel>
            <ProjectsInput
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

        {error ? (
          <p role="alert" className="text-bad text-[12.5px]">
            {error}
          </p>
        ) : null}

        <ProjectsButton
          type="submit"
          variant="primary"
          className="w-full"
          disabled={submitting || (!existingOrgName && !name.trim())}
        >
          {submitting
            ? 'Setting up…'
            : existingOrgName
              ? 'Add 876 Projects'
              : 'Continue'}
        </ProjectsButton>
      </form>
    </main>
  )
}
