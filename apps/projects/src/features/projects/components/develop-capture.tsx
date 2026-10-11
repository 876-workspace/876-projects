'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { plansClient } from '@/lib/client/plans'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'

export function DevelopCapture({
  captureId,
  projectId,
  projects,
}: {
  captureId: string
  projectId: string | null
  projects: { id: string; name: string }[]
}) {
  const router = useRouter()
  const [selected, setSelected] = useState(projectId ?? '')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<{ code: string; message: string } | null>(
    null
  )
  async function develop() {
    setPending(true)
    const result = await plansClient.developCapture(captureId, selected)
    setPending(false)
    if (result.error || !result.data) {
      setError(
        result.error ?? {
          code: 'projects/plan-create-failed',
          message: 'The Plan could not be created.',
        }
      )
      return
    }
    router.push(
      `/projects/${encodeURIComponent(result.data.projectId)}/plans/${encodeURIComponent(result.data.id)}`
    )
    router.refresh()
  }
  return (
    <span className="mt-1.5 flex flex-wrap items-center gap-2">
      {error ? (
        <span role="alert" className="text-bad block w-full text-xs">
          {error.message}
        </span>
      ) : null}
      {!projectId ? (
        <ProjectsNativeSelect
          aria-label="Project for this Plan"
          value={selected}
          onChange={(event) => setSelected(event.target.value)}
        >
          <option value="">Choose Project…</option>
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </ProjectsNativeSelect>
      ) : null}
      <ProjectsButton
        size="sm"
        variant="secondary"
        disabled={pending || !selected}
        onClick={() => void develop()}
      >
        {pending ? 'Creating…' : 'Develop into plan'}
      </ProjectsButton>
    </span>
  )
}
