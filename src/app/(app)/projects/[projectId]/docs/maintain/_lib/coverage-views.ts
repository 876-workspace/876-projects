import {
  DOCS_COVERED_CONTRACT_KINDS,
  docsContractCoverageQuerySchema,
  type DocsContractCoverageQuery,
} from '@876/projects/contracts'

export const KIND_LABEL: Record<
  (typeof DOCS_COVERED_CONTRACT_KINDS)[number],
  string
> = {
  'api-endpoint': 'Endpoint',
  'sdk-resource': 'SDK resource',
  'sdk-method': 'SDK method',
  type: 'Type',
  error: 'Error code',
}

/** The query a coverage URL asks for; unknown values are dropped. */
export function coverageQuery(
  search: Record<string, string | string[] | undefined>
): DocsContractCoverageQuery {
  const pick = (key: string) =>
    typeof search[key] === 'string' && search[key] ? search[key] : undefined
  const parsed = docsContractCoverageQuerySchema.safeParse({
    view: pick('view'),
    publication: pick('publication'),
    state: pick('state'),
  })
  return parsed.success ? parsed.data : {}
}
