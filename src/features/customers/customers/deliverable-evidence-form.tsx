'use client'

import { useState, type FormEvent } from 'react'
import type { AgreementUploadSession } from '@876/projects/customers'
import type { DeliverableEvidenceContentType } from '@876/projects/customers'
import { uploadAgreementFile } from '../data/upload-agreement-file.js'
import { PRIMARY_BUTTON_CLASS } from './shared.js'
import { Button } from '@/design-system/primitives/button'

export const EVIDENCE_CONTENT_TYPES: readonly DeliverableEvidenceContentType[] =
  [
    'application/pdf',
    'image/png',
    'image/jpeg',
    'image/webp',
    'text/plain',
    'text/markdown',
    'application/zip',
  ]
export const EVIDENCE_MAX_BYTES = 25 * 1024 * 1024

export type StartEvidenceUpload = (
  id: string,
  name: string,
  contentType: DeliverableEvidenceContentType,
  size: number
) => Promise<
  | { session: AgreementUploadSession; error?: never }
  | { error: string; session?: never }
>
export type CompleteEvidenceUpload = (
  id: string,
  sessionId: string
) => Promise<
  { fileId: string; error?: never } | { error: string; fileId?: never }
>

/** Ordered evidence flow: validate, upload to Storage, complete, accept. Returns an error message or null. */
export async function submitEvidence(
  file: FormDataEntryValue | null,
  deps: {
    id: string
    subjectHash: string
    start: StartEvidenceUpload
    complete: CompleteEvidenceUpload
    accept: (id: string, subjectHash: string, fileId: string) => Promise<void>
  }
): Promise<string | null> {
  const type =
    file instanceof File
      ? EVIDENCE_CONTENT_TYPES.find((item) => item === file.type)
      : undefined
  if (!(file instanceof File) || !file.size || !type)
    return 'Select a PDF, image, text or zip file.'
  if (file.size > EVIDENCE_MAX_BYTES)
    return 'Evidence files must be 25 MiB or smaller.'
  try {
    const started = await deps.start(deps.id, file.name, type, file.size)
    if (!started.session) return started.error ?? 'Upload could not start.'
    if (!(await uploadAgreementFile(file, started.session)))
      return 'The evidence file could not be uploaded.'
    const completed = await deps.complete(deps.id, started.session.id)
    if (!completed.fileId)
      return completed.error ?? 'Upload could not be completed.'
    await deps.accept(deps.id, deps.subjectHash, completed.fileId)
    return null
  } catch {
    return 'The evidence could not be submitted. Try again.'
  }
}

export function DeliverableEvidenceForm({
  id,
  name,
  subjectHash,
  start,
  complete,
  accept,
}: {
  id: string
  name: string
  subjectHash: string
  start: StartEvidenceUpload
  complete: CompleteEvidenceUpload
  accept: (id: string, subjectHash: string, fileId: string) => Promise<void>
}) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const file = new FormData(event.currentTarget).get('file')
    setBusy(true)
    setError('')
    try {
      setError(
        (await submitEvidence(file, {
          id,
          subjectHash,
          start,
          complete,
          accept,
        })) ?? ''
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <form
      onSubmit={submit}
      className="space-y-1"
      data-testid={`accept-deliverable-${id}`}
    >
      <label className="text-xs">
        Evidence for {name}{' '}
        <input
          type="file"
          name="file"
          accept={EVIDENCE_CONTENT_TYPES.join(',')}
          required
        />
      </label>
      <Button
        variant={null}
        size={null}
        loading={busy}
        type="submit"
        className={PRIMARY_BUTTON_CLASS}
      >
        Upload evidence and accept
      </Button>
      {error ? (
        <p role="alert" className="text-xs">
          {error}
        </p>
      ) : null}
    </form>
  )
}
