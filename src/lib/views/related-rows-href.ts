import { encodeFilterParam } from '@876/projects/views'

/** A list showing only the rows whose `field` names one record. */
export const relatedRowsHref = (
  path: string,
  field: string,
  id: string,
  view = 'system:all'
) =>
  `${path}?${new URLSearchParams({
    view,
    filter: encodeFilterParam({
      logic: 'and',
      conditions: [{ field, operator: 'has-any', value: [id] }],
    }),
  })}`
