'use client'

import { useState, type FormEvent } from 'react'
import type { AgreementUploadSession } from '@876/projects/customers'
import { PRIMARY_BUTTON_CLASS } from './shared.js'

type StartUpload = (
  id: string,
  name: string,
  size: number
) => Promise<
  | { session: AgreementUploadSession; error?: never }
  | { error: string; session?: never }
>

export async function uploadAgreementFile(
  file: File,
  session: AgreementUploadSession
): Promise<boolean> {
  const body = session.upload_body === 'multipart' ? new FormData() : file
  if (body instanceof FormData) body.append('file', file)
  try {
    return (
      await fetch(session.upload_url, {
        method: session.method,
        headers: session.headers,
        body,
      })
    ).ok
  } catch {
    return false
  }
}

export function AgreementUploadForm({
  id,
  title,
  start,
  execute,
}: {
  id: string
  title: string
  start: StartUpload
  execute: (id: string, sessionId: string) => Promise<void>
}) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const file = new FormData(event.currentTarget).get('file')
    if (
      !(file instanceof File) ||
      !file.size ||
      file.type !== 'application/pdf'
    ) {
      setError('Select a signed PDF.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const result = await start(id, file.name, file.size)
      if (!result.session) {
        setError(result.error)
        return
      }
      if (!(await uploadAgreementFile(file, result.session))) {
        setError('The signed copy could not be uploaded.')
        return
      }
      await execute(id, result.session.id)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form onSubmit={submit} data-testid={`execute-agreement-${id}`}>
      <label>
        Signed PDF for {title}{' '}
        <input type="file" name="file" accept="application/pdf" required />
      </label>
      <button disabled={busy} className={PRIMARY_BUTTON_CLASS}>
        Approve and execute
      </button>
      {error ? <p role="alert">{error}</p> : null}
    </form>
  )
}
