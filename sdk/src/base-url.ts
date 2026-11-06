/** A host supplies the API URL; SDK imports never inspect deployment environment. */
export function requireProjectsBaseUrl(baseUrl: string | undefined): string {
  const value = baseUrl?.trim()
  if (!value) throw new TypeError('Projects baseUrl is required.')
  if (!value.startsWith('/') && !/^https?:\/\//.test(value))
    throw new TypeError(
      'Projects baseUrl must be an HTTP(S) URL or a same-origin path.'
    )
  if (value.startsWith('//'))
    throw new TypeError('Projects baseUrl must not be protocol-relative.')
  return value.replace(/\/+$/, '') || '/'
}
