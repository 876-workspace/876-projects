'use client'

import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import { importJobsClient } from '@/lib/client'
import { MAX_IMPORT_BYTES } from '@/types/integrations'

import { LinearApiImportForm } from './linear-api-import-form.js'
import { Label } from '@/design-system/forms/label'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Callout } from '@/design-system/data/callout'
import { Input } from '@/design-system/forms/input'
import { Button } from '@/design-system/primitives/button'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

const LINEAR_API = 'linear-api'

type Props = {
  sources: readonly string[]
}

function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(new Error('read-failed'))
    reader.readAsText(file)
  })
}

export function ImportUploadForm({ sources }: Props) {
  const unsaved = useUnsavedChanges()
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<ClientAppError | null>(null)
  const [selected, setSelected] = useState(sources[0] ?? 'csv')

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = event.currentTarget
    const data = new FormData(form)
    const source = String(data.get('source') ?? '')
    const projectId = String(data.get('projectId') ?? '').trim()
    const linearWorkspaceSlug = String(
      data.get('linearWorkspaceSlug') ?? ''
    ).trim()
    const input = form.querySelector<HTMLInputElement>('input[type="file"]')
    const file = input?.files?.[0]
    if (source === '' || !file) {
      setError({
        code: 'projects/invalid-import-upload',
        message: 'Choose a source and a file to upload.',
      })
      return
    }
    if (file.size > MAX_IMPORT_BYTES) {
      setError({
        code: 'projects/import-too-large',
        message: 'Import files must be 5 MB or smaller.',
      })
      return
    }
    setPending(true)
    setError(null)
    let content: string
    try {
      content = await readFileAsText(file)
    } catch {
      setPending(false)
      setError({
        code: 'projects/import-read-failed',
        message: 'The file could not be read as text.',
      })
      return
    }
    if (content.trim() === '') {
      setPending(false)
      setError({
        code: 'projects/invalid-import-upload',
        message: 'The file is empty.',
      })
      return
    }
    const result = await importJobsClient.create({
      source: source as
        | 'csv'
        | 'jira-csv'
        | 'jira-json'
        | 'trello-json'
        | 'asana-csv'
        | 'zoho-csv'
        | 'linear-csv',
      ...(linearWorkspaceSlug === '' ? {} : { linearWorkspaceSlug }),
      ...(projectId === '' ? {} : { projectId }),
      filename: file.name.slice(0, 255),
      content,
    })
    setPending(false)
    if (result.error || !result.data) {
      setError({
        code: result.error?.code ?? 'projects/import-create-failed',
        message:
          result.error?.message ?? 'The import job could not be created.',
      })
      return
    }
    unsaved.markClean()
    router.push(`/settings/imports/${encodeURIComponent(result.data.id)}`)
    router.refresh()
  }

  const sourceSelect = (
    <div>
      <Label htmlFor="import-source">Source</Label>
      <NativeSelect
        id="import-source"
        name="source"
        value={selected}
        onChange={(event) => {
          setSelected(event.target.value)
          setError(null)
        }}
      >
        {sources.map((source) => (
          <option key={source} value={source}>
            {source}
          </option>
        ))}
        <option value={LINEAR_API}>Linear (API)</option>
      </NativeSelect>
    </div>
  )

  if (selected === LINEAR_API)
    return (
      <div className="flex flex-col gap-4">
        {sourceSelect}
        <LinearApiImportForm />
      </div>
    )

  return (
    <form
      {...unsaved.formProps}
      onSubmit={onSubmit}
      className="flex flex-col gap-4"
    >
      {unsaved.prompt}
      {error ? (
        <Callout tone="negative" role="alert" label="Import not started">
          {error.message}
        </Callout>
      ) : null}
      {sourceSelect}
      <div>
        <Label htmlFor="import-project">Project ID (optional)</Label>
        <Input
          id="import-project"
          name="projectId"
          placeholder="Leave empty to decide per row"
          autoComplete="off"
        />
      </div>
      {selected === 'linear-csv' ? (
        <div>
          <Label htmlFor="import-linear-slug">
            Linear workspace slug (optional)
          </Label>
          <Input
            id="import-linear-slug"
            name="linearWorkspaceSlug"
            placeholder="acme, from linear.app/acme; links need it"
            autoComplete="off"
          />
        </div>
      ) : null}
      <div>
        <Label htmlFor="import-file">File (5 MB or smaller)</Label>
        <Input
          id="import-file"
          name="file"
          type="file"
          accept=".csv,.json,text/csv,application/json"
        />
      </div>
      <div>
        <Button type="submit" loading={pending}>
          Upload and preview
        </Button>
      </div>
    </form>
  )
}
