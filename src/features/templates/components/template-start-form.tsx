'use client'

import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import { formatDateInput, parseDateInput } from '@/lib/date-input'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { FormRow } from '@/design-system/forms/form-row'
import { Input } from '@/design-system/forms/input'
import { Button } from '@/design-system/primitives/button'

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
      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Preview
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <FormRow
            label="Start date"
            htmlFor="template-start"
            required
            hint="The template stores offsets in days, so every date it produces is measured from here."
          >
            <Input
              id="template-start"
              type="date"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              className="w-full sm:w-56"
            />
          </FormRow>

          <div className="flex justify-end">
            <Button type="submit">Preview</Button>
          </div>
        </CardContent>
      </Card>
    </form>
  )
}
