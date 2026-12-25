'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  SOFTWARE_SEED_ROOT_KINDS,
  type SoftwareSeedRootKind,
} from '@876/projects/contracts'
import { client } from '@/lib/client'
import { Input } from '@/design-system/forms/input'
import { Button } from '@/design-system/primitives/button'
import { GuardedForm } from '@/design-system/adaptive/form/guarded-form'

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
      repositoryId: String(formData.get('repositoryId') ?? '').trim() || null,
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
    <GuardedForm
      action={submit}
      className="border-line mt-4 grid max-w-2xl gap-3 rounded-lg border p-4 text-left sm:grid-cols-2"
    >
      <p className="text-fg-muted text-small sm:col-span-2">
        Add a proposed software root from local source observations. A linked
        repository is optional.
      </p>
      <label className="flex flex-col gap-1">
        <span className="text-fg-muted text-caption font-medium">
          Linked repository ID (optional)
        </span>
        <Input name="repositoryId" maxLength={200} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-fg-muted text-caption font-medium">
          Application key
        </span>
        <Input name="applicationKey" required maxLength={120} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-fg-muted text-caption font-medium">
          Application name
        </span>
        <Input name="applicationName" required maxLength={160} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-fg-muted text-caption font-medium">
          Root kind
        </span>
        <select
          name="rootKind"
          defaultValue="app"
          className="border-line bg-raised text-fg text-small h-9 rounded-md border px-2"
        >
          {SOFTWARE_SEED_ROOT_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {kind}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-fg-muted text-caption font-medium">
          Repository root path
        </span>
        <Input name="rootPath" required maxLength={1024} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-fg-muted text-caption font-medium">
          Root name
        </span>
        <Input name="rootName" required maxLength={160} />
      </label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <Button type="submit" loading={busy}>
          Seed software map
        </Button>
        {message ? (
          <p role="status" className="text-fg-muted text-caption">
            {message}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="text-bad text-caption">
            {error}
          </p>
        ) : null}
      </div>
    </GuardedForm>
  )
}
