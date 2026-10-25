'use client'

/** Outcome of a direct-to-provider upload, narrowed to what callers read. */
export interface DirectUploadResult {
  /** Whether the provider answered with a 2xx status. */
  ok: boolean
  /** HTTP status returned by the storage provider. */
  status: number
  /** Raw response body; providers answer failures with an XML error document. */
  body: string
}

/** Parameters for a signed, direct-to-provider file upload. */
export interface DirectUploadParams {
  /** Short-lived signed provider URL. */
  url: string
  /** HTTP method the signature was issued for. */
  method: string
  /** Exact signed headers that must be replayed. */
  headers: Record<string, string>
  /** Bytes being uploaded. */
  file: File
  body?: 'raw' | 'multipart'
  /** Receives the completed fraction between 0 and 1 as bytes are sent. */
  onProgress?: (fraction: number) => void
}

/** Lifecycle of an in-flight upload, in the order the phases occur. */
export type UploadPhase =
  | 'idle'
  | 'starting'
  | 'uploading'
  | 'verifying'
  | 'done'

/**
 * `PUT`s a file straight to the storage provider, reporting byte progress.
 *
 * `fetch` cannot report request-body progress, and a signed provider `PUT` is
 * the one request in the upload flow long enough for a user to watch — so this
 * uses `XMLHttpRequest`, whose `upload.progress` events are the only portable
 * source of a real completion fraction.
 *
 * Transport failures reject; an HTTP error status resolves with `ok: false` so
 * the caller can read the provider's error document and name the cause.
 */
export function putDirectToStorage({
  url,
  method,
  headers,
  file,
  body = 'raw',
  onProgress,
}: DirectUploadParams): Promise<DirectUploadResult> {
  return new Promise<DirectUploadResult>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open(method, url, true)

    for (const [name, value] of Object.entries(headers)) {
      if (body === 'multipart' && /^(content-type|content-length)$/i.test(name)) continue
      xhr.setRequestHeader(name, value)
    }

    if (onProgress)
      xhr.upload.addEventListener('progress', (event) => {
        if (!event.lengthComputable || event.total <= 0) return

        onProgress(Math.min(1, event.loaded / event.total))
      })

    xhr.addEventListener('load', () => {
      onProgress?.(1)
      resolve({
        ok: xhr.status >= 200 && xhr.status < 300,
        status: xhr.status,
        body: xhr.responseText ?? '',
      })
    })
    xhr.addEventListener('error', () =>
      reject(new TypeError('Failed to fetch'))
    )
    xhr.addEventListener('timeout', () =>
      reject(new TypeError('Upload timed out'))
    )
    xhr.addEventListener('abort', () =>
      reject(new DOMException('Upload aborted', 'AbortError'))
    )

    if (body === 'multipart') {
      const form = new FormData()
      form.append('file', file)
      xhr.send(form)
    } else {
      xhr.send(file)
    }
  })
}
