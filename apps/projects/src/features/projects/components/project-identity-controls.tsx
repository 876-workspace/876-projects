'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { Project } from '@876/projects/contracts'
import {
  projectTypeSchema,
  manualProjectIdentitySchema,
} from '@876/projects/project-identity'
import { ProjectMark } from '@876/projects-ui/project-mark'
import { client } from '@/lib/client'

export function ProjectIdentityControls({ project }: { project: Project }) {
  const router = useRouter()
  const [type, setType] = useState(project.identity?.projectType ?? 'other')
  const [iconKey, setIconKey] = useState(
    project.identity?.icon.kind === 'icon' ? project.identity.icon.key : ''
  )
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function save(action: 'save' | 'reset' | 'refresh') {
    setPending(true)
    setError(null)
    try {
      const parsed = manualProjectIdentitySchema.safeParse({
        projectType: type,
        iconKey: iconKey || null,
      })
      if (action === 'save' && !parsed.success) {
        setError('Choose a supported project type and icon.')
        return
      }
      const identity = action === 'save' && parsed.success ? parsed.data : null
      const result = await client.projects.update(
        project.id,
        action === 'refresh' ? { refreshIdentity: true } : { identity }
      )
      if (result.error) setError(result.error.message)
      else router.refresh()
    } finally {
      setPending(false)
    }
  }
  return (
    <details className="border-line rounded-lg border p-3">
      <summary className="text-fg min-h-11 cursor-pointer text-sm font-medium">
        Project appearance
      </summary>
      <div className="space-y-3 pt-2">
        <ProjectMark name={project.name} identity={project.identity} />
        <label className="block text-xs">
          Project type
          <select
            className="border-line bg-surface mt-1 block min-h-11 w-full rounded border p-2"
            value={type}
            disabled={pending}
            onChange={(event) =>
              setType(projectTypeSchema.parse(event.target.value))
            }
          >
            {projectTypeSchema.options.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-xs">
          Icon
          <select
            className="border-line bg-surface mt-1 block min-h-11 w-full rounded border p-2"
            value={iconKey}
            disabled={pending}
            onChange={(event) => setIconKey(event.target.value)}
          >
            {[
              '',
              'layers',
              'app-window',
              'server',
              'package',
              'globe',
              'network',
              'book-open',
            ].map((option) => (
              <option key={option} value={option}>
                {option.replaceAll('-', ' ') || 'Name initials'}
              </option>
            ))}
          </select>
        </label>
        {error ? (
          <p role="alert" className="text-bad text-xs">
            {error}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          {(['save', 'reset', 'refresh'] as const).map((action) => (
            <button
              key={action}
              disabled={pending}
              type="button"
              onClick={() => void save(action)}
              className="border-line min-h-11 rounded border px-3 text-xs"
            >
              {action === 'save'
                ? 'Save appearance'
                : action === 'reset'
                  ? 'Use automatic'
                  : 'Refresh detection'}
            </button>
          ))}
        </div>
      </div>
    </details>
  )
}
