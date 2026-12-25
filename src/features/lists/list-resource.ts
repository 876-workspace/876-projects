import type { ListRows } from '@876/projects/contracts'
import {
  defineResourceViews,
  RESOURCE_VIEWS,
  updateViews,
  type ResourceViewsDefinition,
} from '@876/projects/views'

/** Without the Drafts view, for people who may not read drafts. */
const PUBLISHED_UPDATES = defineResourceViews({
  ...updateViews,
  systemViews: updateViews.systemViews.filter(({ id }) => id !== 'drafts'),
})

export function listResource(
  resource: keyof ListRows,
  canEdit: boolean
): ResourceViewsDefinition {
  return resource === 'projects.updates' && !canEdit
    ? PUBLISHED_UPDATES
    : RESOURCE_VIEWS[resource]!
}
