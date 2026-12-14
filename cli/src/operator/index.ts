import type { HostEnvironment } from '../env.js'
import { commandCatalog, CATALOG_USAGE } from './catalog.js'
import { commandGoals, GOALS_USAGE } from './goals.js'
import { guardDeployRollback } from './deploy-rollback.js'
import { commandIssues, ISSUES_USAGE } from './issues.js'
import { commandLabels, LABELS_USAGE } from './labels.js'
import { commandPolicy, POLICY_USAGE } from './policy.js'
import { commandProjects, PROJECTS_USAGE } from './projects.js'
import { commandRepos, REPOS_USAGE } from './repos.js'
import { commandRouting, ROUTING_USAGE } from './routing.js'
import type { OperatorContext, OperatorOut } from './shared.js'

export { guardDeployRollback }

/** Usage lines for the operator command families, in `cli.ts` usage style. */
export const OPERATOR_USAGE = [
  ...ROUTING_USAGE,
  ...POLICY_USAGE,
  ...REPOS_USAGE,
  ...PROJECTS_USAGE,
  ...GOALS_USAGE,
  ...LABELS_USAGE,
  ...CATALOG_USAGE,
  ...ISSUES_USAGE,
]

export const OPERATOR_GROUPS = [
  'routing',
  'policy',
  'repos',
  'projects',
  'goals',
  'labels',
  'catalog',
  'issues',
] as const

export function isOperatorGroup(group: string | undefined): boolean {
  return (OPERATOR_GROUPS as readonly (string | undefined)[]).includes(group)
}

/** Runs an operator command family; `group` must satisfy `isOperatorGroup`. */
export function commandOperator(
  env: HostEnvironment,
  out: OperatorOut,
  group: string,
  args: string[],
  api?: OperatorContext['api']
): Promise<number> {
  const context: OperatorContext = { homeDir: env.homeDir, out, api }
  switch (group) {
    case 'routing':
      return commandRouting(args, context)
    case 'policy':
      return commandPolicy(args, context)
    case 'repos':
      return commandRepos(args, context)
    case 'goals':
      return commandGoals(args, context)
    case 'projects':
      return commandProjects(args, context)
    case 'issues':
      return commandIssues(args, context)
    case 'labels':
      return commandLabels(args, context)
    default:
      return commandCatalog(args, context)
  }
}
