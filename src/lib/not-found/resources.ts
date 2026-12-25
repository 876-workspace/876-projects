import type { ResourceNotFoundDefinition } from '@/components/ui/not-found'
import {
  Briefcase,
  ClipboardList,
  FlagIcon,
  Folder,
  RefreshCw,
  SearchIcon,
  Sparkles,
  User,
  Users,
} from '@/components/ui/icons'
import { GOAL_LOWER, GOAL_SINGULAR } from '@/lib/goal-term'

/**
 * What each record's not-found page says. It reads the same for a record that
 * does not exist and one the viewer may not see, so it never says which.
 */
const record = (
  noun: string,
  plural: string,
  icon: ResourceNotFoundDefinition['icon'],
  title = `${noun.charAt(0).toUpperCase()}${noun.slice(1)} not found`
): ResourceNotFoundDefinition => ({
  title,
  description: `We couldn't find this ${noun}. It may have been removed, or the link may be wrong.`,
  icon,
  backLabel: `Back to ${plural}`,
})

export const NOT_FOUND_RESOURCES = {
  page: {
    title: 'Page not found',
    description: 'There is nothing at this address.',
    icon: SearchIcon,
    backLabel: 'Back to Home',
  },
  public: {
    title: 'Page not found',
    description:
      'There is nothing at this address. Check the link you were given.',
    icon: SearchIcon,
    backLabel: 'Back',
  },
  issue: record('issue', 'issues', ClipboardList),
  project: record('project', 'projects', Folder),
  goal: record(
    GOAL_LOWER,
    `${GOAL_LOWER}s`,
    FlagIcon,
    `${GOAL_SINGULAR} not found`
  ),
  initiative: record('initiative', 'initiatives', Sparkles),
  plan: record('plan', 'plans', ClipboardList),
  run: record('run', 'runs', RefreshCw),
  cycle: record('cycle', 'cycles', RefreshCw),
  customer: record('customer', 'customers', Briefcase),
  engagement: record('engagement', 'engagements', Briefcase),
  team: record('team', 'teams', Users),
  user: record('user', 'users', User),
  decision: record('decision', 'decisions', ClipboardList),
  release: record('release', 'releases', Folder),
  post: record('post', 'posts', ClipboardList),
  brief: record('brief', 'runs', ClipboardList),
  execution: record('agent session', 'runs', Sparkles),
} satisfies Record<string, ResourceNotFoundDefinition>

export type NotFoundResource = keyof typeof NOT_FOUND_RESOURCES
