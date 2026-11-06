'use client'

import type { IssueTemplate } from '@876/projects/contracts'
import { useEffect, useState } from 'react'
import { ProjectsFormRow } from '@/design-system/forms/projects-form-row'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { request } from '@/lib/client/request'

type Props = {
  value: string
  onSelect: (template: IssueTemplate | null) => void
}

/** Lists the Issue templates the user can read; the choice is applied by the server on create. */
export function IssueTemplatePicker({ value, onSelect }: Props) {
  const [templates, setTemplates] = useState<IssueTemplate[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    request<IssueTemplate[]>('/api/issue-templates', { signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return
        if (result.error) setError(result.error.message)
        else setTemplates(result.data)
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('Templates could not be loaded.')
      })
    return () => controller.abort()
  }, [])

  if (error)
    return (
      <ProjectsNotice
        title="Templates could not be loaded"
        description={`${error} You can still create the issue without one.`}
      />
    )
  if (templates === null)
    return <p className="text-fg-muted text-caption" role="status">Loading templates…</p>
  if (templates.length === 0) return null
  const selected = templates.find((item) => item.id === value)
  return (
    <ProjectsFormRow label="Template" htmlFor="issue-template">
      <ProjectsNativeSelect
        id="issue-template"
        value={value}
        onChange={(event) =>
          onSelect(templates.find((item) => item.id === event.target.value) ?? null)
        }
      >
        <option value="">No template</option>
        {templates.map((template) => (
          <option key={template.id} value={template.id}>
            {template.name}
            {template.teamId ? ' (Team)' : ''}
          </option>
        ))}
      </ProjectsNativeSelect>
      {selected ? (
        <p className="text-fg-muted text-caption mt-1">
          {selected.description ? `${selected.description}. ` : ''}
          {selected.definition.subIssues?.length
            ? `Also creates ${selected.definition.subIssues.length} sub-issue${selected.definition.subIssues.length === 1 ? '' : 's'}.`
            : 'Creates no sub-issues.'}
        </p>
      ) : null}
    </ProjectsFormRow>
  )
}
