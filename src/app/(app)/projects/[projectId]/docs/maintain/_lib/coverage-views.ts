import {
  CONTRACT_KIND_PUBLICATION,
  DOCS_CONTRACT_COVERAGE_STATES,
  DOCS_COVERAGE_VIEWS,
  DOCS_COVERED_CONTRACT_KINDS,
  docsContractCoverageQuerySchema,
  type DocsContractCoverageQuery,
} from '@876/projects/contracts'

import type { UrlFilterField } from '@/components/patterns/list-filter-menu'
import { COVERAGE_STATE_LABEL } from '@/features/docs/components/docs-coverage-panel'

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

export const PUBLICATION_LABEL: Record<string, string> = {
  'api-reference': 'API reference',
  'sdk-reference': 'SDK reference',
  'error-reference': 'Error reference',
}

/** The saved coverage views (D11) as Maintain filters. */
export const COVERAGE_FIELDS: UrlFilterField[] = [
  {
    kind: 'select',
    paramKey: 'view',
    label: 'View',
    defaultValue: '',
    options: [
      { value: '', label: 'Everything' },
      ...DOCS_COVERAGE_VIEWS.map((view) => ({
        value: view.key,
        label: view.label,
      })),
    ],
  },
  {
    kind: 'select',
    paramKey: 'publication',
    label: 'Publication',
    defaultValue: '',
    options: [
      { value: '', label: 'All publications' },
      ...[...new Set(Object.values(CONTRACT_KIND_PUBLICATION))].map(
        (value) => ({ value, label: PUBLICATION_LABEL[value] ?? value })
      ),
    ],
  },
  {
    kind: 'select',
    paramKey: 'state',
    label: 'State',
    defaultValue: '',
    options: [
      { value: '', label: 'All states' },
      ...DOCS_CONTRACT_COVERAGE_STATES.map((state) => ({
        value: state,
        label: COVERAGE_STATE_LABEL[state],
      })),
    ],
  },
]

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
