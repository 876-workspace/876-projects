'use client'

import type { IssueTemplate } from '@876/projects/contracts'
import { useEffect, useState } from 'react'
import { request } from '@/lib/client/request'
import { Callout } from '@/design-system/data/callout'
import { FormRow } from '@/design-system/forms/form-row'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Spinner } from '@/components/ui/components/spinner'

type Props = {
  value: string
  initialTemplate?: IssueTemplate | null
  onSelect: (template: IssueTemplate | null) => void
}

/** Lists the Issue templates the user can read; the choice is applied by the server on create. */
export function IssueTemplatePicker({
  value,
  initialTemplate,
  onSelect,
}: Props) {
  const [templates, setTemplates] = useState<IssueTemplate[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    request<IssueTemplate[]>('/api/issue-templates', {
      signal: controller.signal,
    })
      .then((result) => {
        if (controller.signal.aborted) return
        if (result.error) setError(result.error.message)
        else setTemplates(result.data)
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError('Templates could not be loaded.')
      })
    return () => controller.abort()
  }, [])

  if (error)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="Templates could not be loaded"
      >{`${error} You can still create the issue without one.`}</Callout>
    )
  if (templates === null)
    return (
      <p className="text-fg-muted text-caption">
        <Spinner aria-label="Loading templates" />
      </p>
    )
  const options =
    initialTemplate && !templates.some((item) => item.id === initialTemplate.id)
      ? [...templates, initialTemplate]
      : templates
  if (options.length === 0 && !value) return null
  const selected = options.find((item) => item.id === value)
  return (
    <FormRow label="Template" htmlFor="issue-template">
      <NativeSelect
        id="issue-template"
        value={value}
        onChange={(event) =>
          onSelect(
            options.find((item) => item.id === event.target.value) ?? null
          )
        }
      >
        <option value="">No template</option>
        {value && !selected ? (
          <option value={value}>Saved template unavailable</option>
        ) : null}
        {options.map((template) => (
          <option key={template.id} value={template.id}>
            {template.name}
            {template.teamId ? ' (Team)' : ''}
          </option>
        ))}
      </NativeSelect>
      {selected ? (
        <p className="text-fg-muted text-caption mt-1">
          {selected.description ? `${selected.description}. ` : ''}
          {selected.definition.subIssues?.length
            ? `Also creates ${selected.definition.subIssues.length} sub-issue${selected.definition.subIssues.length === 1 ? '' : 's'}.`
            : 'Creates no sub-issues.'}
        </p>
      ) : null}
    </FormRow>
  )
}
