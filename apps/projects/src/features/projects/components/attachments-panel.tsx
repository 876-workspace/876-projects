'use client'

import { useRouter } from 'next/navigation'
import { useRef, useState } from 'react'
import type { ChangeEvent } from 'react'

import type { AttachmentResourceRef } from '@/types/attachments'
import { attachmentsClient } from '@/lib/client/attachments'
import {
  projectsButtonClass,
  ProjectsButton,
} from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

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
    <section aria-label="Attachments" className="min-w-0">
      <ProjectsCard>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-fg text-[15px] leading-6 font-medium tracking-[-0.01em]">
            Attachments
          </h2>
          {canEdit ? (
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
                  <ProjectsButton
                    type="button"
                    variant="secondary"
                    size="sm"
                    aria-expanded={choosingExisting}
                    onClick={() => setChoosingExisting((open) => !open)}
                  >
                    Attach existing file
                  </ProjectsButton>
                ) : null}
                <ProjectsButton
                  type="button"
                  size="sm"
                  onClick={() => fileInput.current?.click()}
                  disabled={uploading}
                >
                  Add file
                </ProjectsButton>
              </div>
            </>
          ) : null}
        </div>

        {error ? (
          <ProjectsNotice
            title="Attachment not saved"
            description={error.message}
          />
        ) : null}

        {choosingExisting ? (
          <ul aria-label="Files already in this project" className="space-y-2">
            {existingFiles.map((file) => (
              <li
                key={file.fileId}
                className="text-fg flex flex-wrap items-center justify-between gap-3 text-[12.5px]"
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium">
                    {file.name}
                  </span>
                  {file.sizeBytes === null ? null : (
                    <span className="text-fg-muted block text-[11.5px]">
                      {formatBytes(file.sizeBytes)}
                    </span>
                  )}
                </span>
                <ProjectsButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  aria-label={`Attach ${file.name}`}
                  disabled={pendingFileId === file.fileId}
                  onClick={() => void linkExistingFile(file.fileId)}
                >
                  Attach
                </ProjectsButton>
              </li>
            ))}
          </ul>
        ) : null}

        {uploading ? (
          <p role="status" className="text-fg-muted text-[12.5px]">
            {`Uploading ${Math.round(fraction * 100)}%`}
          </p>
        ) : null}

        {rows.length === 0 ? (
          <p className="text-fg-muted text-[12.5px]">
            No files yet. Add a file to share it with the team.
          </p>
        ) : (
          <ul aria-label="Attachments" className="space-y-2">
            {rows.map((row) => (
              <li
                key={row.linkId}
                className="text-fg flex flex-wrap items-center justify-between gap-3 text-[12.5px]"
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium">{row.name}</span>
                  <span className="text-fg-muted block text-[11.5px]">
                    {rowMeta(row)}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  {row.downloadUrl ? (
                    <a
                      href={row.downloadUrl}
                      download={row.name}
                      rel="noreferrer"
                      className={projectsButtonClass('secondary', 'sm')}
                      aria-label={`Download ${row.name}`}
                    >
                      Download
                    </a>
                  ) : null}
                  {canEdit ? (
                    <ProjectsButton
                      type="button"
                      variant="secondary"
                      size="sm"
                      aria-label={`Remove ${row.name}`}
                      disabled={pendingLinkId === row.linkId}
                      onClick={() => void removeAttachment(row.linkId)}
                    >
                      Remove
                    </ProjectsButton>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        )}
      </ProjectsCard>
    </section>
  )
}
