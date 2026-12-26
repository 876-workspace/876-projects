import type { AgreementUploadSession } from '@876/projects/customers'

/** Sends a signed copy to the address the service opened for it. */
export async function uploadAgreementFile(
  file: File,
  session: AgreementUploadSession
): Promise<boolean> {
  const body = session.upload_body === 'multipart' ? new FormData() : file
  if (body instanceof FormData) body.append('file', file)
  try {
    const response = await fetch(session.upload_url, {
      method: session.method,
      headers: session.headers,
      body,
    })
    return response.ok
  } catch {
    return false
  }
}
