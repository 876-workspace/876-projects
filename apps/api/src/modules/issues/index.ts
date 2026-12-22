export * from './issues.routes.js'
export * from './issues.service.js'
export * from './issues.integration.js'
export * from './issues.schemas.js'
export * from './issues.serializers.js'
export {
  createIssueTransaction,
  type TransactionRepo as IssueTransaction,
} from './issues.service.js'
export * from './issue-links.schemas.js'
export * from './issue-links.serializers.js'
export {
  createDependency,
  createRelation,
  listDependencies,
  listDependenciesForIssueIds,
  listRelations,
  removeDependency,
  removeRelation,
  suggestSchedule,
  summarizeLinks,
  updateDependency,
} from './issue-links.service.js'

export { openBlockedProjectIssuesWhere } from './issue-filter-query.js'

export type { IssueActor } from './issue-authorization.js'
export type { IssueStatusCategory } from './issue-lifecycle.js'
export { issueLifecycle } from './issue-lifecycle.js'
export { mutationContext } from './issues.controller.js'
export {
  resolveIssueTeamIdentity,
  type IssueTeamIdentity,
} from './issue-team-authorization.js'
export { markDuplicate } from './issue-links.service.js'
export { recordEarlyClaimRelease } from './issue-claim-history.js'
export {
  AUTO_ASSIGN_AGENT_WORK_PREFERENCE,
  AUTO_ASSIGN_AGENT_WORK_SETTING_KEY,
  resolveAutomaticAssignee,
  type AutomaticAssigneeMetadata,
  type AutomaticAssigneeReason,
  type AutomaticAssigneeStatusMove,
  type IssueAutoAssignContext,
} from './issues.auto-assignee.js'
