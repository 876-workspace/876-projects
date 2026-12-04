/** A saved-report call from the browser: the data, or the message to show. */
export async function reportRequest(
  url: string,
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  body?: unknown
): Promise<
  { data: { id?: string } | null; error: null } | { data: null; error: string }
> {
  try {
    const response = await fetch(url, {
      method,
      ...(body === undefined
        ? {}
        : {
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          }),
    })
    const envelope = await response.json().catch(() => null)
    if (response.ok) return { data: envelope?.data ?? null, error: null }
    return {
      data: null,
      error: envelope?.error?.message ?? 'The request failed. Try again.',
    }
  } catch {
    return { data: null, error: 'The request failed. Try again.' }
  }
}
