import type { ResourceViewsDefinition } from '../schemas.js'
import { goalViews } from './goals.js'
import { initiativeViews } from './initiatives.js'
import { issueViews } from './issues.js'
import { projectViews } from './projects.js'

export { goalViews, initiativeViews, issueViews, projectViews }

/** Every list that has views, by resource key. */
export const RESOURCE_VIEWS: Readonly<Record<string, ResourceViewsDefinition>> =
  Object.fromEntries(
    [issueViews, projectViews, goalViews, initiativeViews].map((definition) => [
      definition.resource,
      definition,
    ])
  )
