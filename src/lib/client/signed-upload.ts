'use client'

export type SignedUploadSession = {
  uploadUrl: string
  uploadBody: 'raw' | 'multipart'
  method: string
  headers: Record<string, string>
}

export type SignedPutResult = { ok: boolean; status: number }

/**
 * `PUT`s bytes straight to a signed provider URL, reporting progress.
 *
 * `fetch` cannot report the fraction of a request body that has been sent, and
 * this is the one request in an upload flow long enough for a user to watch.
 * The bytes never pass through a Projects route handler — the URL is the
 * provider's.
 */
export function putToSignedUrl(
  session: SignedUploadSession,
  file: File,
  onProgress?: (fraction: number) => void
): Promise<SignedPutResult> {
  return new Promise<SignedPutResult>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open(session.method, session.uploadUrl, true)

    for (const [name, value] of Object.entries(session.headers)) {
      if (
        session.uploadBody === 'multipart' &&
        /^(content-type|content-length)$/i.test(name)
      )
        continue
      xhr.setRequestHeader(name, value)
    }

    if (onProgress)
      xhr.upload.addEventListener('progress', (event) => {
        if (!event.lengthComputable || event.total <= 0) return

        onProgress(Math.min(1, event.loaded / event.total))
      })

    xhr.addEventListener('load', () => {
      onProgress?.(1)
      resolve({ ok: xhr.status >= 200 && xhr.status < 300, status: xhr.status })
    })
    xhr.addEventListener('error', () =>
      reject(new TypeError('Failed to fetch'))
    )
    xhr.addEventListener('abort', () =>
      reject(new DOMException('Upload aborted', 'AbortError'))
    )

    if (session.uploadBody === 'multipart') {
      const form = new FormData()
      form.append('file', file)
      xhr.send(form)
    } else {
      xhr.send(file)
    }
  })
}

export function signedUploadFailure(status: number): {
  code: string
  message: string
} {
  if (status === 403)
    return {
      code: 'storage/upload-expired',
      message:
        'The upload link expired before the file finished sending. Try again.',
    }
  if (status === 413)
    return {
      code: 'storage/file-too-large',
      message: 'The file is larger than this upload allows.',
    }

  return {
    code: 'storage/provider-error',
    message: `The storage provider refused the upload (status ${status}).`,
  }
}
