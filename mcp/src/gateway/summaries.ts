/**
 * Resource summaries shown by projects_describe: the noun phrases of plan.md
 * §6.1, verbatim. A registry resource missing here is shown with
 * `TODO(guidance): resource summary`.
 */
export const RESOURCE_SUMMARIES: Readonly<Record<string, string>> = {
  acceptance_criteria: 'Acceptance criteria on an Issue',
  access_request: "A worker's request for access to an Issue or capability",
  activity: 'Recent activity in a project',
  ai_catalog: 'Search across the AI catalogue',
  ai_catalog_developer: 'A company that develops AI models',
  ai_catalog_family: 'A family of related AI models',
  authorization: "The user's recorded authorization for a piece of work",
  automation_rule: 'A rule that acts when an event happens',
  behaviour_change: 'A change in how the software behaves',
  brief: 'A worker assignment on a Run step',
  brief_note: 'A note on a Brief',
  capture: 'A captured idea or note waiting to be organized',
  change_entry: 'An entry in a change tour',
  change_order: 'A priced change to an approved client scope baseline',
  change_tour: 'A guided tour of a change set',
  client_request: 'A request from a client on an engagement',
  code_attribution: 'Which run or agent wrote which code',
  code_branch: 'The Git branch for an Issue',
  code_pull_request: 'A pull request linked to work',
  correction: 'A correction to a recorded fact',
  custom_module: 'A custom record module',
  custom_module_field: 'A field on a custom module',
  custom_record: 'A record in a custom module',
  custom_field: 'A workspace Issue custom field definition',
  cycle: 'A scheduled iteration of work',
  decision: 'A recorded choice with its reasons',
  decision_impact: 'What a Decision affects',
  decision_reference: 'Links between a Decision and other records',
  delegation: "A delegated worker's state",
  delivery_approval: "A person's approval of a Plan or Goal",
  delivery_library: 'Delivery Library catalog, templates, selections and pins',
  deployment: 'A recorded deployment',
  development_reconciliation_candidate: 'Code activity not yet linked to work',
  discussion: 'A discussion thread',
  discussion_post: 'A post in a discussion',
  docs_coverage: 'How much of a code reference is documented',
  docs_error: 'An error code with its explanation',
  docs_page: 'A documentation page',
  docs_gap: 'Missing or stale documentation',
  docs_policy: 'The documentation policy in force for a project',
  docs_publication: 'A typed book of documentation pages',
  docs_reference: 'A code reference entry, such as a method or type',
  document_register: 'A document filed against a Customers record',
  escaped_defect: 'A defect found after release',
  example: 'A concrete example of a statement or entity',
  execution: 'An agent session on a Run',
  execution_item: 'An item an execution worked on',
  execution_report: "An execution's report of what it did and checked",
  execution_rollup: 'A summary across an execution and its children',
  execution_timeline: 'The timeline of an execution',
  execution_turn: 'One turn of an execution',
  finding: 'A review finding',
  github_issue: 'A GitHub issue linked to an 876 Issue',
  github_repository: 'A connected GitHub repository',
  glossary_term: 'A defined word of the shared language',
  goal: 'A result that groups Issues',
  goal_comment: 'A comment on a Goal',
  guidance: 'A guidance document served by 876',
  initiative: 'A group of projects toward one outcome',
  initiative_update: 'A status update on an initiative',
  issue: 'A unit of work with acceptance criteria',
  issue_comment: 'A comment on an Issue',
  issue_dependency: 'A blocking relation between Issues',
  issue_development_link: 'A branch, commit or PR linked to an Issue',
  issue_plan: "An Issue's implementation plan",
  issue_relation: 'A non-blocking relation between Issues',
  issue_template: 'A template for new Issues',
  knowledge_source: 'A repository file that owns an ADR or glossary',
  label: 'A label for Issues',
  lifecycle: 'States and transitions of a lifecycle entity',
  member: 'A person who works in Projects',
  metric: 'A registered statistic calculated for a scope',
  phase_note: 'A note on a plan phase',
  plan: 'A plan for a Goal or delivery',
  plan_artifact: 'A file or exhibit attached to a plan',
  plan_document: 'A document in a plan',
  plan_exhibit: 'An exhibit shown in a plan',
  plan_feedback: 'Feedback on a plan',
  plan_phase: 'A phase of a plan',
  planning_capability: 'What planning features are available',
  preference: 'A resolved preference setting',
  project: 'A project',
  project_budget: 'A money or hour limit on a project',
  project_rate: 'A bill and cost rate on a project',
  project_resource: 'A link or resource on a project',
  project_update: 'A project status update',
  record_attachment: 'A file attached to a record',
  release: 'A release of a unit',
  release_notes: 'Notes for a release',
  release_unit: 'A releasable unit',
  report: 'A delivery, time, health or workload report',
  repository: 'A repository registered in 876',
  review_finding: 'Findings from reviews',
  review_pattern: 'Recurring review patterns',
  review_quality: 'Review quality measures',
  review_unreviewed: 'Changes nobody has reviewed',
  run: 'A delivery run with steps and workers',
  run_step: 'A phase of a Run',
  run_task: 'A tracked task on a Run',
  session: 'An agent session',
  setting: 'The definition of a software setting',
  software_entity: 'A documented part of the software',
  statement: 'An agreed, observed, verified and reviewed rule',
  task_list: 'A task list',
  team: 'A Team and its settings',
  team_member: 'A person in a Team',
  template: 'A template for records',
  time_entry: 'Time recorded against work',
  time_summary: 'Totals of recorded time',
  verification: 'A recorded check and its result',
  webhook_delivery: 'One attempt to send an event to a webhook',
  webhook_endpoint: 'An https URL that receives project events',
  work_handoff: 'Briefs handed to a cloud agent, with their progress',
  work_item_type: 'A kind of work item',
  workflow: 'Multi-step operations you run with projects_workflow',
  workflow_state: 'A workflow state for Issues',
  workspace: 'The current workspace',
}

/** Worked calls shown by projects_describe, by operation id. */
export const OPERATION_EXAMPLES: Readonly<Record<string, string>> = {
  'issue.create':
    'projects_write {"resource":"issue","action":"create","items":[{"input":{"project":"APP","type":"feature","title":"Customer search by phone number","summary":"Support staff cannot find a customer by phone number.","description":"## Problem or use case\\nCallers give a phone number and nothing else.\\n\\n## Proposed capability\\nThe customer search also looks at phone numbers.","goal":"customer-search"}}]}',
  'issue.update':
    'projects_write {"resource":"issue","action":"update","items":[{"ref":"APP-12","input":{"summary":"Support staff cannot find a customer by any phone number."}}]}',
  'goal.create':
    'projects_write {"resource":"goal","action":"create","items":[{"input":{"projectId":"prj_123","name":"Customer search","summary":"Support staff find any customer in one search.","description":"## Summary\\nSupport staff find any customer in one search.\\n\\n## Success measures\\nNine in ten searches find the customer first.\\n\\n## Out of scope\\nSearch across organizations."}}]}',
  'goal.update':
    'projects_write {"resource":"goal","action":"update","items":[{"ref":"ms_123","input":{"summary":"Support staff find any customer by name or phone number."}}]}',
  'issue_comment.create':
    'projects_write {"resource":"issue_comment","action":"create","items":[{"ref":"APP-12","input":{"body":"The search now covers mobile numbers too."}}]}',
  'metric.get':
    'projects_read {"resource":"metric","action":"get","refs":["issues-completed","issue-cycle-time"],"filter":{"scope":{"type":"project","id":"prj_123"},"window":{"kind":"period","period":"last-30-days"},"compare":"previous-period"}}',
  'metric.list': 'projects_read {"resource":"metric","action":"list"}',
  'issue.list':
    'projects_read {"resource":"issue","action":"list","filter":{"project":"APP","type":"bug","state":"open","order":"priority"}}\nprojects_read {"resource":"issue","action":"list","filter":{"state":"completed","completedSince":"-P7D"}}',
  'issue.delete':
    'projects_write {"resource":"issue","action":"delete","confirm":true,"items":[{"ref":"PROJ-12","input":{}}]}',
  'time_entry.update':
    'projects_write {"resource":"time_entry","action":"update","items":[{"ref":"te_123","input":{"note":"Reviewed the pull request"}}]}',
  'time_entry.delete':
    'projects_write {"resource":"time_entry","action":"delete","confirm":true,"items":[{"ref":"te_123","input":{}}]}',
  'template.create':
    'projects_write {"resource":"template","action":"create","items":[{"input":{"key":"website-launch","name":"Website launch","definition":{"schemaVersion":1}}}]}',
  'template.update':
    'projects_write {"resource":"template","action":"update","items":[{"ref":"tmpl_123","input":{"name":"Website launch"}}]}',
  'template.delete':
    'projects_write {"resource":"template","action":"delete","confirm":true,"items":[{"ref":"tmpl_123","input":{}}]}',
  'issue_template.list':
    'projects_read {"resource":"issue_template","action":"list"}',
  'issue_template.get':
    'projects_read {"resource":"issue_template","action":"get","refs":["itmpl_123"]}',
  'issue_template.create':
    'projects_write {"resource":"issue_template","action":"create","items":[{"input":{"name":"Bug report","definition":{"schemaVersion":1,"defaults":{"priority":"high"}}}}]}',
  'issue_template.update':
    'projects_write {"resource":"issue_template","action":"update","items":[{"ref":"itmpl_123","input":{"name":"Defect report"}}]}',
  'issue_template.delete':
    'projects_write {"resource":"issue_template","action":"delete","confirm":true,"items":[{"ref":"itmpl_123","input":{}}]}',
  'automation_rule.list':
    'projects_read {"resource":"automation_rule","action":"list"}',
  'automation_rule.get':
    'projects_read {"resource":"automation_rule","action":"get","refs":["arl_123"]}',
  'automation_rule.create':
    'projects_write {"resource":"automation_rule","action":"create","items":[{"input":{"name":"Label new work","trigger":"work-item.created","actions":[{"type":"add-label","label":"triage"}]}}]}',
  'automation_rule.update':
    'projects_write {"resource":"automation_rule","action":"update","items":[{"ref":"arl_123","input":{"priority":2}}]}',
  'automation_rule.enable':
    'projects_write {"resource":"automation_rule","action":"enable","items":[{"ref":"arl_123","input":{}}]}',
  'automation_rule.disable':
    'projects_write {"resource":"automation_rule","action":"disable","items":[{"ref":"arl_123","input":{}}]}',
  'automation_rule.delete':
    'projects_write {"resource":"automation_rule","action":"delete","confirm":true,"items":[{"ref":"arl_123","input":{}}]}',
  'webhook_endpoint.list':
    'projects_read {"resource":"webhook_endpoint","action":"list"}',
  'webhook_endpoint.get':
    'projects_read {"resource":"webhook_endpoint","action":"get","refs":["whe_123"]}',
  'webhook_endpoint.create':
    'projects_write {"resource":"webhook_endpoint","action":"create","items":[{"input":{"url":"https://example.com/hooks/876","eventTypes":["work-item.created"],"secret":"<at least 16 characters>"}}]}',
  'webhook_endpoint.update':
    'projects_write {"resource":"webhook_endpoint","action":"update","items":[{"ref":"whe_123","input":{"enabled":false}}]}',
  'webhook_endpoint.delete':
    'projects_write {"resource":"webhook_endpoint","action":"delete","confirm":true,"items":[{"ref":"whe_123","input":{}}]}',
  'webhook_delivery.list':
    'projects_read {"resource":"webhook_delivery","action":"list","filter":{"endpoint":"whe_123","status":"failed"}}',
  'project_budget.get':
    'projects_read {"resource":"project_budget","action":"get","refs":["PROJ"]}',
  'project_budget.set':
    'projects_write {"resource":"project_budget","action":"set","items":[{"ref":"PROJ","input":{"scope":"project","hours":120}}]}',
  'project_rate.get':
    'projects_read {"resource":"project_rate","action":"get","refs":["PROJ"]}',
  'project_rate.set':
    'projects_write {"resource":"project_rate","action":"set","items":[{"ref":"PROJ","input":{"scope":"project","billRateMinor":15000,"costRateMinor":9000,"currency":"USD"}}]}',
  'team.list': 'projects_read {"resource":"team","action":"list"}',
  'team.get':
    'projects_read {"resource":"team","action":"get","refs":["team_123"]}',
  'team.create':
    'projects_write {"resource":"team","action":"create","items":[{"input":{"name":"Web","key":"WEB","slug":"web"}}]}',
  'team.update':
    'projects_write {"resource":"team","action":"update","items":[{"ref":"team_123","input":{"triageEnabled":true}}]}',
  'team.retire':
    'projects_write {"resource":"team","action":"retire","items":[{"ref":"team_123","input":{}}]}',
  'team_member.list':
    'projects_read {"resource":"team_member","action":"list","filter":{"team":"team_123"}}',
  'team_member.add':
    'projects_write {"resource":"team_member","action":"add","items":[{"ref":"team_123","input":{"membership":"mem_123"}}]}',
  'team_member.remove':
    'projects_write {"resource":"team_member","action":"remove","items":[{"ref":"team_123","input":{"membership":"mem_123"}}]}',
}

export const MISSING_RESOURCE_SUMMARY = 'TODO(guidance): resource summary'

export const resourceSummary = (resource: string): string =>
  RESOURCE_SUMMARIES[resource] ?? MISSING_RESOURCE_SUMMARY

const MAX_SUMMARY = 110

/**
 * The first sentence of the legacy tool's description with the tool's own
 * name and any other legacy tool name removed, at most 110 characters. Empty
 * results become `TODO(guidance): summary for {id}`.
 */
export function operationSummary(
  op: { id: string; description: string },
  toolNames: readonly string[]
): string {
  const first = op.description.trim().split(/(?<=[.!?])\s/)[0] ?? ''
  let text = first
  for (const name of [...toolNames].sort((a, b) => b.length - a.length))
    text = text.replaceAll(name, '')
  text = text
    .replace(/\(\s*\)/g, '')
    .replace(/\s+([,;:.)])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .replace(/[\s:;,-]+$/, '')
    .trim()
  if (text.replace(/[^a-z]/gi, '').length < 12)
    return `TODO(guidance): summary for ${op.id}`
  if (text.length > MAX_SUMMARY)
    return `${text.slice(0, MAX_SUMMARY - 1).replace(/\s+\S*$/, '')}…`
  return text.endsWith('.') ? text.slice(0, -1) : text
}
