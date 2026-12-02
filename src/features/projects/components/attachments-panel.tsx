'use client'

import { useRouter } from 'next/navigation'
import { useRef, useState } from 'react'
import type { ChangeEvent } from 'react'

import type { AttachmentResourceRef } from '@/types/attachments'
import { attachmentsClient } from '@/lib/client/attachments'
import { buttonVariants } from '@/design-system/primitives/button'
import { Section, SectionHeader } from '@/components/patterns/section'
import { Button } from '@/design-system/primitives/button'
import { Card, CardContent } from '@/design-system/data/card'
import { Callout } from '@/design-system/data/callout'

/** One linked file, resolved server-side to what a row has to show. */
export type AttachmentRow = {
  linkId: string
  fileId: string
  name: string
  sizeBytes: number | null
  contentType: string | null
  addedByLabel: string
  downloadUrl: string | null
}

/**
 * A file the organization already holds, offered so a record can link it
 * instead of uploading the same bytes again.
 */
export type AttachmentCandidate = {
  fileId: string
  name: string
  sizeBytes: number | null
}

type Props = AttachmentResourceRef & {
  rows: readonly AttachmentRow[]
  existingFiles: readonly AttachmentCandidate[]
  canEdit: boolean
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const kilobytes = bytes / 1024
  if (kilobytes < 1024) return `${Math.round(kilobytes)} KB`
  return `${(kilobytes / 1024).toFixed(1)} MB`
}

function rowMeta(row: AttachmentRow): string {
  return [
    row.sizeBytes === null ? null : formatBytes(row.sizeBytes),
    row.contentType,
    `Added by ${row.addedByLabel}`,
  ]
    .filter(Boolean)
    .join(' · ')
}

/**
 * Files attached to one record.
 *
 * The rows are rendered from what Storage returned — a name, a size, a content
 * type and a short-lived signed URL. Nothing here previews or inspects a file,
 * and the download link is the provider's URL, never a Projects route.
 */
export function AttachmentsPanel({
  resourceType,
  resourceId,
  rows,
  existingFiles,
  canEdit,
}: Props) {
  const router = useRouter()
  const fileInput = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [fraction, setFraction] = useState(0)
  const [pendingLinkId, setPendingLinkId] = useState<string | null>(null)
  const [pendingFileId, setPendingFileId] = useState<string | null>(null)
  const [choosingExisting, setChoosingExisting] = useState(false)
  const [error, setError] = useState<{ code: string; message: string } | null>(
    null
  )

  async function uploadFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || uploading) return

    setError(null)
    setFraction(0)
    setUploading(true)
    const result = await attachmentsClient.uploadFile({
      file,
      resourceType,
      resourceId,
      onProgress: setFraction,
    })
    setUploading(false)

    if (result.error) {
      setFraction(0)
      setError(result.error)
      return
    }

    setFraction(0)
    router.refresh()
  }

  async function removeAttachment(linkId: string) {
    if (pendingLinkId) return
    setPendingLinkId(linkId)
    setError(null)
    const result = await attachmentsClient.removeLink(linkId, {
      resourceType,
      resourceId,
    })
    setPendingLinkId(null)

    if (result.error) {
      setError(result.error)
      return
    }

    router.refresh()
  }

  /**
   * Links a file the organization already holds. Storage refuses a file the
   * organization may not read, so a failure here is reported and the picker
   * stays open rather than claiming the record has the file.
   */
  async function linkExistingFile(fileId: string) {
    if (pendingFileId) return
    setPendingFileId(fileId)
    setError(null)
    const result = await attachmentsClient.link({
      fileId,
      resourceType,
      resourceId,
    })
    setPendingFileId(null)

    if (result.error) {
      setError(result.error)
      return
    }

    setChoosingExisting(false)
    router.refresh()
  }

  return (
    <Section aria-label="Attachments" className="min-w-0">
      <SectionHeader
        title="Attachments"
        action={
          canEdit ? (
            <>
              <input
                ref={fileInput}
                type="file"
                className="hidden"
                aria-label="Choose a file to attach"
                onChange={uploadFile}
              />
              <div className="flex flex-wrap items-center gap-2">
                {existingFiles.length > 0 ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    aria-expanded={choosingExisting}
                    onClick={() => setChoosingExisting((open) => !open)}
                  >
                    Attach existing file
                  </Button>
                ) : null}
                <Button
                  type="button"
                  size="sm"
                  onClick={() => fileInput.current?.click()}
                  disabled={uploading}
                >
                  Add file
                </Button>
              </div>
            </>
          ) : undefined
        }
      />
      <Card>
        <CardContent>
          {error ? (
            <Callout tone="negative" role="alert" label="Attachment not saved">
              {error.message}
            </Callout>
          ) : null}

          {choosingExisting ? (
            <ul
              aria-label="Files already in this project"
              className="space-y-2"
            >
              {existingFiles.map((file) => (
                <li
                  key={file.fileId}
                  className="text-fg text-small flex flex-wrap items-center justify-between gap-3"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium">
                      {file.name}
                    </span>
                    {file.sizeBytes === null ? null : (
                      <span className="text-fg-muted text-caption block">
                        {formatBytes(file.sizeBytes)}
                      </span>
                    )}
                  </span>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    aria-label={`Attach ${file.name}`}
                    disabled={pendingFileId === file.fileId}
                    onClick={() => void linkExistingFile(file.fileId)}
                  >
                    Attach
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}

          {uploading ? (
            <p role="status" className="text-fg-muted text-small">
              {`Uploading ${Math.round(fraction * 100)}%`}
            </p>
          ) : null}

          {rows.length === 0 ? (
            <p className="text-fg-muted text-small">
              No files yet. Add a file to share it with the team.
            </p>
          ) : (
            <ul aria-label="Attachments" className="space-y-2">
              {rows.map((row) => (
                <li
                  key={row.linkId}
                  className="text-fg text-small flex flex-wrap items-center justify-between gap-3"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium">
                      {row.name}
                    </span>
                    <span className="text-fg-muted text-caption block">
                      {rowMeta(row)}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    {row.downloadUrl ? (
                      <a
                        href={row.downloadUrl}
                        download={row.name}
                        rel="noreferrer"
                        className={buttonVariants({
                          variant: 'secondary',
                          size: 'sm',
                        })}
                        aria-label={`Download ${row.name}`}
                      >
                        Download
                      </a>
                    ) : null}
                    {canEdit ? (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        aria-label={`Remove ${row.name}`}
                        disabled={pendingLinkId === row.linkId}
                        onClick={() => void removeAttachment(row.linkId)}
                      >
                        Remove
                      </Button>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </Section>
  )
}
