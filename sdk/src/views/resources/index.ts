import type { ResourceViewsDefinition } from '../schemas.js'
import { cycleViews } from './cycles.js'
import { goalViews } from './goals.js'
import { initiativeViews } from './initiatives.js'
import { issueViews } from './issues.js'
import { labelViews } from './labels.js'
import { projectViews } from './projects.js'
import { taskListViews } from './task-lists.js'
import { teamViews } from './teams.js'
import { updateViews } from './updates.js'

export { CYCLE_STATUSES } from './cycles.js'
export {
  cycleViews,
  goalViews,
  initiativeViews,
  issueViews,
  labelViews,
  projectViews,
  taskListViews,
  teamViews,
  updateViews,
}

/** Every list that has views, by resource key. */
export const RESOURCE_VIEWS: Readonly<Record<string, ResourceViewsDefinition>> =
  Object.fromEntries(
    [
      cycleViews,
      goalViews,
      initiativeViews,
      issueViews,
      labelViews,
      projectViews,
      taskListViews,
      teamViews,
      updateViews,
    ].map((definition) => [definition.resource, definition])
  )
