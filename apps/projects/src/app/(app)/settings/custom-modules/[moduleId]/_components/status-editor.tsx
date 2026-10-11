'use client'

import { useState } from 'react'

import type { CustomModuleStatus } from '@876/projects-ui/custom-modules/types'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsFieldLabel } from '@/design-system/primitives/projects-field-label'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'

type StatusDraft = {
  key: string
  label: string
  category: CustomModuleStatus['category']
}

const CATEGORIES: { value: CustomModuleStatus['category']; label: string }[] = [
  { value: 'open', label: 'Open' },
  { value: 'in-progress', label: 'In progress' },
  { value: 'done', label: 'Done' },
]

function domId(index: number, field: string): string {
  return `status-${index}-${field}`.replace(/[^a-zA-Z0-9_-]/g, '-')
}

function toDraft(status: CustomModuleStatus): StatusDraft {
  return { key: status.key, label: status.label, category: status.category }
}

function toStatus(draft: StatusDraft, position: number): CustomModuleStatus {
  return {
    key: draft.key,
    label: draft.label,
    category: draft.category,
    position,
  }
}

function nextKey(taken: string[]): string {
  let index = taken.length + 1
  while (taken.includes(`status-${index}`)) index += 1
  return `status-${index}`
}

/**
 * Projects-owned status pipeline editor. Posts the ordered list as JSON in
 * a `statuses` field, which is exactly what the API stores.
 */
export function ProjectsStatusEditor({
  initial,
}: {
  initial: readonly CustomModuleStatus[]
}) {
  const [statuses, setStatuses] = useState<StatusDraft[]>(() =>
    [...initial].sort((a, b) => a.position - b.position).map(toDraft)
  )

  const serialized = JSON.stringify(
    statuses.map((draft, index) => toStatus(draft, index))
  )

  function updateStatus(index: number, patch: Partial<StatusDraft>) {
    setStatuses((current) =>
      current.map((status, position) =>
        position === index ? { ...status, ...patch } : status
      )
    )
  }

  function addStatus() {
    setStatuses((current) => {
      const taken = current.map((status) => status.key)
      const key = nextKey(taken)
      return [...current, { key, label: key, category: 'open' as const }]
    })
  }

  function removeStatus(index: number) {
    setStatuses((current) =>
      current.filter((_, position) => position !== index)
    )
  }

  function moveStatus(index: number, offset: number) {
    setStatuses((current) => {
      const target = index + offset
      if (target < 0 || target >= current.length) return current
      const next = [...current]
      const [moved] = next.splice(index, 1)
      next.splice(target, 0, moved)
      return next
    })
  }

  return (
    <div data-slot="status-editor" className="flex flex-col gap-4">
      <input type="hidden" name="statuses" value={serialized} readOnly />

      {statuses.length === 0 ? (
        <p className="text-fg-muted text-[12.5px]">No statuses yet.</p>
      ) : null}

      <ul className="flex flex-col gap-3">
        {statuses.map((status, index) => (
          <li
            key={`${index}-${status.key}`}
            data-slot="status-editor-row"
            className="border-line flex flex-col gap-3 rounded-[14px] border p-3"
          >
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-36 flex-1">
                <ProjectsFieldLabel htmlFor={domId(index, 'key')}>
                  Key
                </ProjectsFieldLabel>
                <ProjectsInput
                  id={domId(index, 'key')}
                  value={status.key}
                  onChange={(event) =>
                    updateStatus(index, { key: event.target.value })
                  }
                />
              </div>
              <div className="min-w-36 flex-1">
                <ProjectsFieldLabel htmlFor={domId(index, 'label')}>
                  Label
                </ProjectsFieldLabel>
                <ProjectsInput
                  id={domId(index, 'label')}
                  value={status.label}
                  onChange={(event) =>
                    updateStatus(index, { label: event.target.value })
                  }
                />
              </div>
              <div className="min-w-36 flex-1">
                <ProjectsFieldLabel htmlFor={domId(index, 'category')}>
                  Category
                </ProjectsFieldLabel>
                <ProjectsNativeSelect
                  id={domId(index, 'category')}
                  value={status.category}
                  onChange={(event) =>
                    updateStatus(index, {
                      category: event.target
                        .value as CustomModuleStatus['category'],
                    })
                  }
                >
                  {CATEGORIES.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </ProjectsNativeSelect>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <ProjectsButton
                type="button"
                variant="secondary"
                size="sm"
                disabled={index === 0}
                onClick={() => moveStatus(index, -1)}
              >
                Move up
              </ProjectsButton>
              <ProjectsButton
                type="button"
                variant="secondary"
                size="sm"
                disabled={index === statuses.length - 1}
                onClick={() => moveStatus(index, 1)}
              >
                Move down
              </ProjectsButton>
              <ProjectsButton
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => removeStatus(index)}
              >
                Remove
              </ProjectsButton>
            </div>
          </li>
        ))}
      </ul>

      <div>
        <ProjectsButton
          type="button"
          variant="secondary"
          size="sm"
          onClick={addStatus}
        >
          Add status
        </ProjectsButton>
      </div>
    </div>
  )
}
