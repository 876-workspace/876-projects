'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  SOFTWARE_SEED_ROOT_KINDS,
  type SoftwareSeedRootKind,
} from '@876/projects/contracts'
import { client } from '@/lib/client'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsInput } from '@/design-system/primitives/projects-input'

export function SoftwareSeedAction({ projectId }: { projectId: string }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function submit(formData: FormData) {
    setBusy(true)
    setError(null)
    setMessage(null)
    const result = await client.software.seed(projectId, {
      repositoryId: String(formData.get('repositoryId') ?? '').trim(),
      application: {
        key: String(formData.get('applicationKey') ?? '').trim(),
        name: String(formData.get('applicationName') ?? '').trim(),
      },
      roots: [
        {
          path: String(formData.get('rootPath') ?? '').trim(),
          rootKind: String(formData.get('rootKind')) as SoftwareSeedRootKind,
          name: String(formData.get('rootName') ?? '').trim(),
        },
      ],
    })
    setBusy(false)
    if (result.error) {
      setError(result.error.message)
      return
    }
    setMessage(
      result.data.created.length
        ? 'The software map now includes this repository root.'
        : 'The application and repository root are already in the software map.'
    )
    router.refresh()
  }

  return (
    <form
      action={submit}
      className="border-line mt-4 grid max-w-2xl gap-3 rounded-lg border p-4 text-left sm:grid-cols-2"
    >
      <p className="text-fg-muted text-[12.5px] sm:col-span-2">
        Seed one structural root from a repository already linked to this
        project. The seed creates concepts and source bindings, not Docs pages.
      </p>
      <label className="flex flex-col gap-1">
        <span className="text-fg-muted text-[11.5px] font-medium">
          Linked repository ID
        </span>
        <ProjectsInput name="repositoryId" required maxLength={200} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-fg-muted text-[11.5px] font-medium">
          Application key
        </span>
        <ProjectsInput name="applicationKey" required maxLength={120} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-fg-muted text-[11.5px] font-medium">
          Application name
        </span>
        <ProjectsInput name="applicationName" required maxLength={160} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-fg-muted text-[11.5px] font-medium">
          Root kind
        </span>
        <select
          name="rootKind"
          defaultValue="app"
          className="border-line bg-surface text-fg h-9 rounded-md border px-2 text-[12.5px]"
        >
          {SOFTWARE_SEED_ROOT_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {kind}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-fg-muted text-[11.5px] font-medium">
          Repository root path
        </span>
        <ProjectsInput name="rootPath" required maxLength={1024} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-fg-muted text-[11.5px] font-medium">
          Root name
        </span>
        <ProjectsInput name="rootName" required maxLength={160} />
      </label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <ProjectsButton type="submit" disabled={busy}>
          {busy ? 'Seeding…' : 'Seed software map'}
        </ProjectsButton>
        {message ? (
          <p role="status" className="text-fg-muted text-[12px]">
            {message}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="text-bad text-[12px]">
            {error}
          </p>
        ) : null}
      </div>
    </form>
  )
}
