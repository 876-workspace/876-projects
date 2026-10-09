'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@876/ui/button'
import type { AppErrorValue } from '@876/ui/app-error'
import { plansClient } from '@/lib/client/plans'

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
  const [error, setError] = useState<AppErrorValue | null>(null)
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
    <span className="block space-y-2">
      {error ? (
        <span role="alert" className="text-destructive block text-sm">
          {error.message}
        </span>
      ) : null}
      {!projectId ? (
        <select
          aria-label="Project for this Plan"
          value={selected}
          onChange={(event) => setSelected(event.target.value)}
          className="bg-background max-w-full rounded border p-2 text-sm"
        >
          <option value="">Choose Project…</option>
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </select>
      ) : null}
      <Button
        size="sm"
        variant="outline"
        disabled={pending || !selected}
        onClick={() => void develop()}
      >
        {pending ? 'Creating…' : 'Develop into plan'}
      </Button>
    </span>
  )
}
