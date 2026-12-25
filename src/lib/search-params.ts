/** A page's `searchParams`, or an address's own parameters. */
export type SearchParamsInput =
  URLSearchParams | Readonly<Record<string, string | string[] | undefined>>

/** The same parameters as `URLSearchParams`, without the empty values. */
export function toSearchParams(input: SearchParamsInput): URLSearchParams {
  if (input instanceof URLSearchParams) return new URLSearchParams(input)
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(input))
    for (const item of [value ?? []].flat())
      if (item !== '') params.append(key, item)
  return params
}
