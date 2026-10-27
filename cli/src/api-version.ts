/** Older deployments do not expose a commit; keep that distinction visible. */
export async function apiVersion(
  baseUrl: string,
  fetchImpl: typeof fetch
): Promise<string> {
  try {
    const response = await fetchImpl(`${baseUrl.replace(/\/$/, '')}/health`, {
      signal: AbortSignal.timeout(5000),
    })
    if (!response.ok) return 'unknown'
    const body: unknown = await response.json()
    if (typeof body !== 'object' || body === null || !('data' in body))
      return 'unknown'
    const data = body.data
    if (typeof data !== 'object' || data === null || !('commit' in data))
      return 'unknown (API does not report a commit)'
    return typeof data.commit === 'string' && data.commit
      ? data.commit
      : 'unknown (commit not configured)'
  } catch {
    return 'unknown (health check unavailable)'
  }
}
