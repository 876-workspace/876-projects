import {
  PLAN_ARTIFACT_MAX_SOURCE_BYTES,
  type PlanArtifact,
} from '@876/projects/contracts'
import { useEffect, useState } from 'react'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'
import { Button } from '@/design-system/primitives/button'
import { Spinner } from '@/components/ui/components/spinner'

export type ArtifactPick = {
  artifactId: string
  version: number
  title: string
  description: string
}

export type ArtifactUploadInput = {
  file: File
  title: string
  description: string
  fallbackText: string
  searchableSummary: string
}

export type ArtifactSource = {
  listArtifacts: () => Promise<PlanArtifact[]>
  resolveArtifact: (
    artifactId: string,
    version: number
  ) => Promise<{ available: boolean } | null>
  /**
   * Host-owned create + signed-upload + publish flow. Present only when the
   * host can create artifacts; the dialog never duplicates lifecycle logic.
   */
  uploadArtifact?: (input: ArtifactUploadInput) => Promise<{
    artifactId: string
    version: number
  }>
}

/**
 * Interactive-artifact picker. With a host source it lists artifacts and
 * verifies the pinned version before insert; standalone it accepts a
 * manually entered pin (unavailable pins render their stored fallback).
 * Transport failures are reported distinctly from empty state with a retry.
 */
export function ArtifactDialog({
  source,
  onApply,
  onClose,
}: {
  source?: ArtifactSource
  onApply: (pick: ArtifactPick) => void
  onClose: () => void
}) {
  const [artifacts, setArtifacts] = useState<PlanArtifact[] | null>(
    source ? null : []
  )
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [artifactId, setArtifactId] = useState('')
  const [version, setVersion] = useState('')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)
  const [uploadOpen, setUploadOpen] = useState(false)
  const [uploadFile, setUploadFile] = useState<File | null>(null)
  const [uploadTitle, setUploadTitle] = useState('')
  const [uploadDescription, setUploadDescription] = useState('')
  const [uploadFallback, setUploadFallback] = useState('')
  const [uploadSummary, setUploadSummary] = useState('')
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const unsaved = useUnsavedChanges()

  useEffect(() => {
    if (!source) return
    let cancelled = false
    source
      .listArtifacts()
      .then((rows) => {
        if (cancelled) return
        setArtifacts(rows)
        if (rows.length > 0 && artifactId === '') {
          const first = rows[0]!
          setArtifactId(first.id)
          setVersion(String(first.currentVersion))
          setTitle(first.title)
          setDescription(first.description)
        }
      })
      .catch((cause: unknown) => {
        if (cancelled) return
        setLoadError(
          cause instanceof Error && cause.message
            ? cause.message
            : 'Artifacts could not be loaded.'
        )
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, reloadKey])

  function selectArtifact(id: string) {
    setArtifactId(id)
    const found = artifacts?.find((row) => row.id === id)
    if (!found) return
    setVersion(String(found.currentVersion))
    setTitle(found.title)
    setDescription(found.description)
  }

  function retryLoad() {
    setArtifacts(null)
    setLoadError(null)
    setReloadKey((key) => key + 1)
  }

  async function apply() {
    setError(null)
    const trimmedVersion = version.trim()
    if (!artifactId.trim()) {
      setError('Choose an artifact.')
      return
    }
    if (!/^\d+$/.test(trimmedVersion)) {
      setError('Enter a version number of 1 or more.')
      return
    }
    const parsed = Number.parseInt(trimmedVersion, 10)
    if (!Number.isSafeInteger(parsed) || parsed < 1) {
      setError('Enter a version number of 1 or more.')
      return
    }
    if (!title.trim()) {
      setError('Enter a title.')
      return
    }
    if (source) {
      setChecking(true)
      try {
        const resolved = await source.resolveArtifact(artifactId.trim(), parsed)
        if (!resolved || !resolved.available) {
          setError('That artifact version is unavailable.')
          return
        }
      } catch {
        setError(
          'That version could not be verified. Check your connection and try again.'
        )
        return
      } finally {
        setChecking(false)
      }
    }
    unsaved.markClean()
    onApply({
      artifactId: artifactId.trim(),
      version: parsed,
      title: title.trim(),
      description: description.trim(),
    })
  }

  async function upload() {
    if (!source?.uploadArtifact) return
    setUploadError(null)
    if (!uploadFile) {
      setUploadError('Choose an HTML file to upload.')
      return
    }
    if (uploadFile.size > PLAN_ARTIFACT_MAX_SOURCE_BYTES) {
      setUploadError('That file exceeds the 1 MiB artifact limit.')
      return
    }
    if (!uploadTitle.trim()) {
      setUploadError('Enter a title for the new artifact.')
      return
    }
    if (!uploadFallback.trim()) {
      setUploadError('Enter the static fallback shown without scripts.')
      return
    }
    if (!uploadSummary.trim()) {
      setUploadError('Enter the searchable summary.')
      return
    }
    setUploading(true)
    try {
      const published = await source.uploadArtifact({
        file: uploadFile,
        title: uploadTitle.trim(),
        description: uploadDescription.trim(),
        fallbackText: uploadFallback.trim(),
        searchableSummary: uploadSummary.trim(),
      })
      const rows = await source.listArtifacts()
      setArtifacts(rows)
      const created = rows.find((row) => row.id === published.artifactId)
      setArtifactId(published.artifactId)
      setVersion(String(published.version))
      setTitle(created?.title ?? uploadTitle.trim())
      setDescription(created?.description ?? uploadDescription.trim())
      setUploadOpen(false)
      setUploadFile(null)
    } catch (cause: unknown) {
      setUploadError(
        cause instanceof Error && cause.message
          ? cause.message
          : 'The upload could not be completed. Try again.'
      )
    } finally {
      setUploading(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Insert artifact"
      onInput={unsaved.formProps.onInput}
      onChange={unsaved.formProps.onChange}
    >
      {unsaved.prompt}
      <h2>Insert artifact</h2>
      {source ? (
        artifacts === null ? (
          loadError ? (
            <div>
              <p role="alert">{loadError}</p>
              <button type="button" onClick={retryLoad}>
                Retry
              </button>
            </div>
          ) : (
            <p>
              <Spinner />
            </p>
          )
        ) : artifacts.length === 0 ? (
          <p>No artifacts yet. Upload one first, then insert it here.</p>
        ) : (
          <label>
            Artifact
            <select
              aria-label="Artifact"
              value={artifactId}
              onChange={(event) => selectArtifact(event.target.value)}
            >
              {artifacts.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.title} (v{row.currentVersion})
                </option>
              ))}
            </select>
          </label>
        )
      ) : (
        <label>
          Artifact ID
          <input
            aria-label="Artifact ID"
            value={artifactId}
            onChange={(event) => setArtifactId(event.target.value)}
            placeholder="art_…"
          />
        </label>
      )}
      {source?.uploadArtifact ? (
        <div>
          <button
            type="button"
            aria-expanded={uploadOpen}
            onClick={() => {
              setUploadOpen((open) => !open)
              setUploadError(null)
            }}
          >
            {uploadOpen ? 'Hide upload' : 'Upload new artifact'}
          </button>
          {uploadOpen ? (
            <div>
              <label>
                HTML file
                <input
                  aria-label="HTML file"
                  type="file"
                  accept="text/html,.html,.htm"
                  onChange={(event) =>
                    setUploadFile(event.target.files?.[0] ?? null)
                  }
                />
              </label>
              <label>
                New artifact title
                <input
                  aria-label="New artifact title"
                  value={uploadTitle}
                  onChange={(event) => setUploadTitle(event.target.value)}
                />
              </label>
              <label>
                New artifact description
                <textarea
                  aria-label="New artifact description"
                  value={uploadDescription}
                  onChange={(event) => setUploadDescription(event.target.value)}
                />
              </label>
              <label>
                Static fallback
                <textarea
                  aria-label="Static fallback"
                  value={uploadFallback}
                  onChange={(event) => setUploadFallback(event.target.value)}
                  placeholder="Readable text shown without scripts"
                />
              </label>
              <label>
                Searchable summary
                <textarea
                  aria-label="Searchable summary"
                  value={uploadSummary}
                  onChange={(event) => setUploadSummary(event.target.value)}
                  placeholder="Indexed instead of the source"
                />
              </label>
              {uploadError ? <p role="alert">{uploadError}</p> : null}
              <Button
                variant={null}
                size={null}
                loading={uploading}
                type="button"
                onClick={() => void upload()}
              >
                Upload and select
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
      <label>
        Version
        <input
          aria-label="Version"
          inputMode="numeric"
          value={version}
          onChange={(event) => setVersion(event.target.value)}
        />
      </label>
      <label>
        Title
        <input
          aria-label="Title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
      </label>
      <label>
        Description
        <textarea
          aria-label="Description"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
      </label>
      {error ? <p role="alert">{error}</p> : null}
      <div>
        <Button
          variant={null}
          size={null}
          loading={checking}
          type="button"
          onClick={() => void apply()}
        >
          Insert
        </Button>
        <button type="button" onClick={() => unsaved.requestLeave(onClose)}>
          Cancel
        </button>
      </div>
    </div>
  )
}
