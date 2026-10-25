'use client'

import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import { formatDateInput, parseDateInput } from '@/lib/date-input'
import { ProjectsFormRow } from '@/design-system/forms/projects-form-row'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsSectionHeading } from '@/design-system/primitives/projects-section-heading'

/**
 * The start date the preview is rendered for.
 *
 * The preview itself is server-rendered from `?start=`, so this form only
 * moves the URL — it holds no preview state of its own.
 */
export function TemplateStartForm({
  basePath,
  startDate,
}: {
  basePath: string
  startDate: string
}) {
  const router = useRouter()
  const [value, setValue] = useState(startDate)

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const parsed = parseDateInput(value)
    const query = parsed === null ? '' : `?start=${formatDateInput(parsed)}`
    router.replace(`${basePath}${query}`, { scroll: false })
  }

  return (
    <form
      onSubmit={onSubmit}
      className="flex max-w-3xl flex-col gap-5"
      aria-label="Preview"
    >
      <ProjectsCard className="flex flex-col gap-5">
        <ProjectsSectionHeading title="Preview" />
        <ProjectsFormRow
          label="Start date"
          htmlFor="template-start"
          required
          hint="The template stores offsets in days, so every date it produces is measured from here."
        >
          <ProjectsInput
            id="template-start"
            type="date"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            className="w-full sm:w-56"
          />
        </ProjectsFormRow>

        <div className="flex justify-end">
          <ProjectsButton type="submit">Preview</ProjectsButton>
        </div>
      </ProjectsCard>
    </form>
  )
}
