import type { HttpStatusCode } from '@876/projects/shared/core/index'
import type { CompletionBlocker } from '@876/projects/contracts'

export const PROJECTS_ERRORS = {
  'projects/planning-incomplete': {
    message: 'The plan or brief is missing required sections.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/docs-unit-owner-not-found': {
    message:
      "No Software Entity owns this page's source paths. Run the docs.init workflow for the repository, or create the owning entity with projects_write resource software_entity action update, then publish again.",
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/client-outdated': {
    message:
      'This client is older than the Projects API supports. Update it and restart the harness.',
    httpStatus: 426 as HttpStatusCode,
  },
  ISSUE_CLAIMED: {
    message:
      'This Issue is already in progress, held by {holder}. Pick other work, or pass join: true when it is the same delivery, a review or a fix.',
    httpStatus: 409 as HttpStatusCode,
  },
  SCOPE_CONFLICT: {
    message:
      'The declared path scope overlaps the live claim held by {holder} on the same repository and branch.',
    httpStatus: 409 as HttpStatusCode,
  },
  'agent-sessions/unfinished-children': {
    message: 'Unfinished child executions require acknowledgement.',
    httpStatus: 409 as HttpStatusCode,
  },
  'agent-sessions/not-found': {
    message: 'Agent session not found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'agent-sessions/no-person': {
    message: 'This session names no person, so it has no access to Projects.',
    httpStatus: 403 as HttpStatusCode,
  },
  'live/not-found': {
    message:
      'This agent is not in the live view, or you cannot read its Project.',
    httpStatus: 404 as HttpStatusCode,
  },
  'live/cursor-expired': {
    message: 'This cursor is older than one hour. Read the list again.',
    httpStatus: 410 as HttpStatusCode,
  },
  'agent-sessions/transaction-timeout': {
    message: 'The agent session operation timed out. Retry the operation.',
    httpStatus: 503 as HttpStatusCode,
  },
  'agent-sessions/ended': {
    message: 'This agent session has ended.',
    httpStatus: 409 as HttpStatusCode,
  },
  'agent-sessions/runtime-owned': {
    message:
      'A runtime still owns this execution. Cancel it through its daemon.',
    httpStatus: 409 as HttpStatusCode,
  },
  'agent-sessions/project-required': {
    message: 'A project is required.',
    httpStatus: 422 as HttpStatusCode,
  },
  'agent-sessions/issue-not-found': {
    message: 'Issue not found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'agent-sessions/depth-exceeded': {
    message: 'Maximum delegation depth exceeded.',
    httpStatus: 422 as HttpStatusCode,
  },
  'agent-sessions/invalid-parent': {
    message:
      'The new parent must be another live session that is not this session or a descendant of it.',
    httpStatus: 422 as HttpStatusCode,
  },
  'agent-sessions/reparent-forbidden': {
    message:
      'Delegated worker credentials cannot re-parent sessions; re-parent with your own 876 credentials (eight76 reparent).',
    httpStatus: 403 as HttpStatusCode,
  },
  'agent-sessions/not-yours': {
    message:
      'This agent session belongs to {owner}. Ask them, or an administrator of the organization, to change or end it.',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/issue-draft-not-found': {
    message: 'This private draft is not available.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/issue-draft-conflict': {
    message:
      'The draft changed on another device or was already published. Reload it before saving again.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/issue-retention-conflict': {
    message: 'This Team’s retention policy changed. Reload it before saving.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/issue-retention-preview-changed': {
    message: 'The eligible Issue count changed. Preview the policy again.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/issue-auto-close-ineligible': {
    message: 'The Issue no longer qualifies for automatic closure.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/issue-auto-close-policy-conflict': {
    message: 'This Team’s policy changed. Reload it before saving.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/issue-auto-close-preview-changed': {
    message: 'The eligible Issue count changed. Review the preview again.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/milestone-promotion-conflict': {
    message:
      'The milestone, selected issues or destination changed. Review before continuing.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/milestone-promotion-team-unavailable': {
    message:
      'The source lead Team cannot keep its existing access settings on a new Project.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/duplicate-evidence-scope': {
    message:
      'This duplicate and canonical Issue do not share a safe evidence scope.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/duplicate-evidence-relation-required': {
    message:
      'Mark this Issue as a duplicate of the selected canonical Issue first.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/issue-update-conflict': {
    message: 'This issue changed while it was being edited. Please retry.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/issue-identifier-conflict': {
    message: 'The issue identifier is already in use.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/issue-project-required': {
    message: 'Select a project for this issue before using this operation.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/invalid-issue-assignee': {
    message: 'The assignee must be an active workspace member.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/team-not-found': {
    message: 'Team not found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/team-member-not-found': {
    message: 'Team member not found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/team-member-ineligible': {
    message:
      'An active Core Membership and Projects assignment are required. Guests cannot own Teams.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/team-membership-type-unavailable': {
    message:
      'Core must provide the Membership member type before this Team operation.',
    httpStatus: 503 as HttpStatusCode,
  },
  'projects/team-final-owner': {
    message: 'An active Team must retain an active owner.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/team-parent-membership-required': {
    message: 'A child Team still requires this parent membership.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/team-retired': {
    message: 'Restore the Team before adding members or work.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/team-guest-access-exists': {
    message: 'Remove existing guest access before disallowing guests.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/team-key-taken': {
    message: 'The Team key or slug is already in use.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/team-group-binding-exists': {
    message: 'This Core Group is already bound to the Team.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/team-group-binding-not-found': {
    message: 'Team Group binding not found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/team-group-sync-not-entitled': {
    message: 'Core Group synchronization is not included in this entitlement.',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/team-not-in-project': {
    message: 'The selected Team is not active and attached to this Project.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/project-lead-team-required': {
    message:
      'Every Project with Team associations must have one lead Team. Set the lead before adding contributors.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/team-hierarchy-forbidden': {
    message: 'Organization permission is required to change Team hierarchy.',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/team-hierarchy-cycle': {
    message: 'A Team cannot be placed under itself or one of its descendants.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/team-hierarchy-depth-exceeded': {
    message: 'This change would exceed the organization Team hierarchy depth.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/team-hierarchy-entitlements-unavailable': {
    message: 'Core hierarchy entitlements are unavailable.',
    httpStatus: 503 as HttpStatusCode,
  },
  'projects/team-hierarchy-preview-stale': {
    message:
      'The Team changed after the preview. Refresh the preview and try again.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/team-hierarchy-private-parent': {
    message:
      'A private parent requires an explicit restrictive child visibility policy.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/docs-teamspace-not-found': {
    message: 'Docs Teamspace not found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/docs-teamspace-private-not-entitled': {
    message:
      'Private Docs Teamspaces are not included in this organization entitlement.',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/docs-teamspace-guest-ineligible': {
    message: 'This Docs Teamspace does not allow guest navigation access.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/docs-teamspace-entitlements-unavailable': {
    message: 'Core Docs Teamspace entitlements are unavailable.',
    httpStatus: 503 as HttpStatusCode,
  },
  'projects/team-limit-reached': {
    message: 'The organization has reached its Team entitlement limit.',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/team-entitlements-unavailable': {
    message: 'Core Team entitlements are unavailable.',
    httpStatus: 503 as HttpStatusCode,
  },
  'projects/team-private-not-entitled': {
    message: 'Private Teams are not included in this organization entitlement.',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/team-required': {
    message: 'Select a Team for this Issue.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/authorization-denied': {
    message:
      'Current session permission does not authorize this work mutation.',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/authorization-context-unavailable': {
    message:
      'The active session and assignment authorization could not be resolved.',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/task-structural-wrapper': {
    message: 'Task titles describe the action/result, not the plan position.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/workspace-announcement-not-found': {
    message: 'Workspace announcement not found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/unknown-module': {
    message: 'This application module is not supported.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/module-required': {
    message: 'This foundational module cannot be disabled.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/historical-reconciliation-ineligible': {
    message:
      'Only pre-policy legacy Runs with no active executions may receive audited partial historical reconciliation. Fresh Runs must use normal completion.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/reconciliation-pending': {
    message:
      'Reconciliation remains pending in the durable server queue; retry is scheduled.',
    httpStatus: 503 as HttpStatusCode,
  },
  'projects/reconcile-scope-required': {
    message:
      'Reconciliation needs a scope: runId or a non-empty executionIds list.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/preferences-unavailable': {
    message:
      'The settings could not be read, so nothing was changed. Try again in a moment.',
    httpStatus: 503 as HttpStatusCode,
  },
  'projects/launch-rules-unavailable': {
    message:
      'The launch rules could not be read, so no worker was started. No rule was changed. Try again in a moment.',
    httpStatus: 503 as HttpStatusCode,
  },
  'projects/preference-unknown': {
    message: 'Preference key is not defined.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/preference-scope-invalid': {
    message: 'This preference cannot be set at the requested scope.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/preference-value-invalid': {
    message: 'Preference value does not match the definition schema.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/preference-revision-conflict': {
    message:
      'This setting changed since you read it (now revision {revision}). Read it again and reapply your change.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/workspace-url-key-unavailable': {
    message: 'This workspace URL key is not available. Choose a different key.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/export-policy-blocked': {
    message: 'This workspace restricts exports.',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/custom-module-form-too-many-fields': {
    message: 'Record intake forms support up to 100 custom properties.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/custom-module-form-changed': {
    message: 'This form changed. Reload it before submitting.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/custom-module-form-retry-conflict': {
    message: 'This submission was already used with different answers.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/record-detail-layout-invalid-property': {
    message:
      'A property no longer belongs to this module. Reload the settings and try again.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/record-detail-layout-conflict': {
    message:
      'The module changed while you were editing. Reload the settings and try again.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/preference-forbidden': {
    message:
      'You cannot change this setting at this scope. Personal settings belong to their user; other scopes need the settings.edit permission.',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/preference-locked': {
    message:
      'This setting is locked by the {lockedBy} and cannot be changed at a narrower scope.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/preference-profile-unknown': {
    message: 'Settings profile {profile} does not exist.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/guidance-not-found': {
    message: 'Published guidance or revision was not found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/guidance-scope-invalid': {
    message: 'Guidance scope does not belong to this organization.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/guidance-release-invalid': {
    message:
      'Guidance release rejected. Re-read channel pointers and publish to canary before promotion; protected artifacts cannot be retired.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/guidance-core-protected': {
    message:
      'The protected Core must remain mandatory with universal applicability.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/guidance-mirrored-not-publishable': {
    message:
      'Mirrored repository instructions are archived, not delivered; the repository files are the source.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/guidance-slug-taken': {
    message:
      'A shared rule named {slug} already exists. Open it and add this Project to it instead.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/capture-not-found': {
    message: 'The capture could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/capture-already-promoted': {
    message: 'This capture has already been promoted.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/tenant-not-found': {
    message: 'This organization does not have a 876 Projects workspace.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/project-not-found': {
    message: 'The project could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/project-key-taken': {
    message: 'Another project already uses that key.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/project-slug-taken': {
    message: 'Another project already uses that name.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/release-not-found': {
    message: 'The release could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/release-unit-not-found': {
    message:
      'No release unit {unit} in this Project. List units with projects_read resource release_unit.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/release-version-taken': {
    message:
      'Version {version} of {unit} already exists. Released versions never change; prepare the next version instead.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/release-version-invalid': {
    message:
      'Version {version} is not a 0.x.y version. Every unit stays below 1.0.0 until a Decision says otherwise.',
    httpStatus: 400 as HttpStatusCode,
  },
  'projects/release-immutable': {
    message:
      'Release {unit} {version} is released and cannot change. Withdraw it or release a new version.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/release-not-candidate': {
    message:
      'Release {unit} {version} is {status}. Only a candidate can be published.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/release-not-ready': {
    message: '{n} readiness checks block this release: {labels}.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/deploy-freeze': {
    message:
      'Production deploys are frozen for {scope} until {until}: {reason}. Wait, or ask someone with deployments.promote to override with a reason.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/release-standards-check-required': {
    message:
      'This organization requires a clean shared-rules check before publishing. Run `eight76 guidance check` in {repository} and fix what it reports.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/deployment-not-released': {
    message:
      'Only a released Release can be deployed to production. {unit} {version} is {status}.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/rollback-target-missing': {
    message:
      'No earlier released version of {unit} was deployed to {environment}; nothing to roll back to.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/deployment-not-found': {
    // TODO(guidance): wording for a missing deployment
    message: 'The deployment could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/public-sharing-blocked': {
    message: 'Workspace policy does not allow public sharing for this Project.',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/public-sharing-teams-invalid': {
    message: 'Choose active Teams in the current workspace.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/release-revision-conflict': {
    // TODO(guidance): wording for a stale release revision
    message:
      'The release changed since it was read. Reload it and retry with the current revision.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/release-transition-invalid': {
    // TODO(guidance): wording for a disallowed release status change
    message: 'Release {unit} {version} is {status} and cannot become {to}.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/release-publish-incomplete': {
    // TODO(guidance): wording for a release missing commit or tag
    message:
      'Release {unit} {version} needs {missing} before it can be published.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/release-unit-taken': {
    // TODO(guidance): wording for a duplicate unit tag prefix or package name
    message:
      'Another release unit in this organization already uses that tag prefix or package name.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/release-project-mismatch': {
    message: 'The release does not belong to the issue project.',
    httpStatus: 400 as HttpStatusCode,
  },
  'projects/store-text-too-long': {
    message:
      '{store} text for {locale} is {length} characters; the limit is {limit}.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/release-notes-invalid': {
    message: 'The notes have {n} problems; see warnings.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/invalid-project-key': {
    message: 'A project key must be 2 to 10 uppercase letters or digits.',
    httpStatus: 400 as HttpStatusCode,
  },
  'projects/issue-intake-form-not-found': {
    message: 'Issue intake form not found or closed.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/issue-intake-request-conflict': {
    message: 'This submission ID has already been used for different answers.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/issue-not-found': {
    message: 'The issue could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/development-link-not-found': {
    message: 'The development link could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/repository-not-found': {
    message: 'The repository could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/project-repository-not-found': {
    message: 'That repository is not linked to this project.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/software-entity-not-found': {
    message: 'The software entity could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/software-entity-conflict': {
    message: 'The software entity changed. Refresh it before saving.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/software-disabled': {
    message: 'Software understanding is disabled for this organization.',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/software-binding-invalid': {
    message: 'The source binding is invalid for this project.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/software-relation-kinds-invalid': {
    message:
      'A {type} relation cannot join a {fromKind} to a {toKind}. It joins {allowed}.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/software-reconciliation-conflict': {
    message:
      'This reconciliation source reference already records a different change set.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/docs-page-key-reserved': {
    message:
      'This page key starts with a word Docs uses for its own pages (maintain, new, revisions, products, sets). Choose another key.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/docs-page-not-found': {
    message: 'The Docs page could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/docs-approval-forbidden': {
    message: 'Only a person who maintains Docs can approve documentation.',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/docs-approval-not-pending': {
    message: 'Nothing on this page is waiting for approval.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/docs-revision-not-found': {
    message: 'The Docs revision could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/docs-draft-conflict': {
    message: 'This Run already has an open Docs draft for the page.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/docs-section-conflict': {
    message:
      'A Docs section changed since the caller read it; re-read the section and retry with the current version.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/run-not-found': {
    message: 'The Run could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/run-title-required': {
    message: 'Give the Run a title that says what it delivers.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/run-plan-revision-conflict': {
    message: 'The Run is pinned to a different plan revision.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/run-step-not-found': {
    message: 'The Step could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/brief-not-found': {
    message: 'The Brief could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/brief-phase-has-brief': {
    message:
      'This phase already has a Brief. Edit it instead; each edit is kept as a revision.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/brief-key-conflict': {
    message:
      'A Brief with key {briefKey} already exists in this Run. Use a different key or edit the existing Brief.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/brief-structure-locked': {
    message:
      'A worker is running on Brief {briefKey}, so its {fields} cannot change now. Edit the text instead, or wait for the worker to stop.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/brief-live-attempt': {
    message:
      'Brief {briefKey} already has a live attempt in another Run. Wait for it to finish or stop it before starting an attempt in a different Run.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/brief-has-attempts': {
    message:
      'Brief {briefKey} already has recorded attempts and cannot be deleted.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/brief-run-required': {
    message:
      'This Brief belongs to a phase and has no Run yet. Start a Run for the phase first.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/software-statement-not-found': {
    message: 'The statement could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/software-example-not-found': {
    message: 'The example could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/software-setting-not-found': {
    message: 'The setting could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/software-lifecycle-not-found': {
    message: 'The lifecycle could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/glossary-term-not-found': {
    message: 'The term could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/behaviour-change-not-found': {
    message: 'The behaviour change could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/knowledge-source-not-found': {
    message: 'The knowledge source could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/knowledge-git-owned': {
    message:
      'This {record} is owned by Git file {path}. Edit {path} in the repository instead.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/walkthrough-not-found': {
    message: 'The walkthrough could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/knowledge-conflict': {
    message:
      'The record changed since it was read. Read it again and repeat the change.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/knowledge-duplicate': {
    message: 'A record with this key already exists.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/knowledge-person-required': {
    message:
      'Only a signed-in person can mark something agreed, rejected, confirmed or reviewed.',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/knowledge-issue-required': {
    message:
      'A statement that differs from the code needs a linked Issue. Link one or create it first.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/knowledge-recommendation-required': {
    message: 'A question needs a recommended answer so work can continue.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/brief-parent-invalid': {
    message:
      'The parent Brief must belong to the same Run and cannot be this Brief or one of its children.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/brief-size-exceeds-route': {
    message:
      'Brief {briefKey} is {size}, but {model} takes at most {maxSize} Briefs in this project. Choose another target, split the Brief, or change the size limit setting.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/model-not-allowed': {
    message:
      '{model} is not allowed to work on this project. Allowed: {allowed}.',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/execution-policy-refused': {
    message: '{summary}',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/execution-policy-acceptance-blocked': {
    message: '{summary}',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/run-dependency-not-found': {
    message: 'The implementation dependency could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/decision-not-found': {
    message: 'The implementation decision could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/decision-approval-required': {
    message: 'This project requires a person to approve decisions.',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/plan-approval-refused': {
    message: '{reason}',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/plan-approval-not-found': {
    message: 'Approval not found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/plan-approval-ended': {
    message: '{reason}',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/decision-number-unknown': {
    message: 'Plan {plan} has no Decision {number}.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/decision-plan-required': {
    message: 'A Decision number such as {number} needs the plan it belongs to.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/decision-transition-invalid': {
    message:
      'A {from} Decision cannot become {to}. Proposed Decisions are accepted or rejected; accepted Decisions are superseded by a newer Decision.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/decision-reference-invalid': {
    message:
      'The link target {targetType} {targetId} does not exist in this organization, or the relation is not allowed for it.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/decision-supersede-invalid': {
    message:
      'A Decision can only be superseded by a different, accepted or proposed Decision in the same project.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/execution-required': {
    message: 'This operation requires an identified root Execution.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/operation-lock-held': {
    message: 'This operation scope is already locked.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/operation-lock-lost': {
    message: 'The operation lock has expired or changed owners.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/machine-not-found': {
    message: 'The target machine could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/machine-ambiguous': {
    message: 'Multiple machines share that label. Target the machine by ID.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/machine-offline': {
    message: 'The target machine is offline.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/machine-draining': {
    message: 'The target machine is draining and not accepting new jobs.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/daemon-command-not-found': {
    message: 'The daemon command could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/daemon-command-conflict': {
    message: 'The daemon command state does not allow that transition.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/daemon-command-terminal': {
    message: 'The daemon command has already finished.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/execution-not-found': {
    message: 'The agent execution could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/execution-parent-not-found': {
    message: 'The parent execution could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/harness-session-not-found': {
    message: 'The harness session could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/harness-session-source-conflict': {
    message:
      'This harness session source reference is already used by another session.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/execution-session-invalid': {
    message:
      'The harness session does not exist in this tenant and cannot be linked.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/execution-terminal': {
    message:
      'This attempt is terminal. Start a new Run/Execution to continue implementation.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/execution-already-running': {
    message: 'This execution is already running.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/execution-already-completed': {
    message: 'This execution finished successfully and cannot be restarted.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/plan-not-found': {
    message: 'The Plan could not be found for this run.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/plan-phase-not-found': {
    message: 'The Plan phase could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/usage-filter-ambiguous': {
    message:
      'Several records have this key. Add the project, plan or Run, or use the id.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/plan-phase-number-conflict': {
    message: 'A phase with this number already exists in the Plan.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/plan-import-invalid': {
    message: 'The planning folder cannot be imported: {reason}',
    httpStatus: 422 as HttpStatusCode,
  },
  'plan/completed': {
    message:
      'This plan belongs to a completed run and cannot change. Write a new plan in a new folder and link it with the plan.supersede workflow.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/cleanup-receipt-not-found': {
    message: 'The cleanup receipt could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/run-task-not-found': {
    message: 'The implementation task could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/stale-task-revision': {
    message:
      'The task snapshot is based on an older revision. Refresh and retry the sync.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/step-source-conflict': {
    message: 'This step source reference is already used by another run.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/execution-report-not-found': {
    message: 'The execution report could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/invalid-execution-transition': {
    message:
      'This execution status transition is not allowed. A retry requires a new execution.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/task-already-delegated': {
    message: 'This task already has a live delegated execution.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/invalid-run-transition': {
    message: 'This Run status transition is not allowed.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/execution-acceptance-actor-invalid': {
    message:
      'The accepting execution must be a different execution in the same run.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/execution-brief-run-mismatch': {
    message:
      "Brief {briefKey} belongs to Run {briefRunId}, not Run {runId}. Omit runId to use the Brief's Run.",
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/runtime-status-terminal': {
    message:
      'Execution {executionId} already ended as {status}; its process status cannot change.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/brief-attempt-conflict': {
    message:
      'This session is already working on Brief {currentBriefKey}, so it cannot join Brief {briefKey}. Finish the current Brief first, or start a separate worker.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/brief-attempt-run-conflict': {
    message:
      'Cannot join Brief {briefKey} from Run {runId}. The Brief is on Run {briefRunId}. Start a separate worker for that Brief.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/brief-closed': {
    message:
      'Brief {briefKey} is closed. Create a new Brief if the assignment changed, or reopen this one.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/brief-blocked-by-decision': {
    // TODO(guidance): wording for delegating or launching onto a Brief blocked by open Decisions
    message:
      'Brief {briefKey} is blocked by open Decision(s): {decisions}. Accept or reject the Decision(s) first, or pass allowOpenDecisions: true to override.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/work-handoff-not-found': {
    message: 'The handoff could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/work-handoff-closed': {
    message: 'This handoff is closed. Create a new one for unfinished Briefs.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/work-handoff-mixed-projects': {
    message:
      'The Briefs of one handoff must belong to one project. Create a handoff for each project.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/work-handoff-brief-taken': {
    message:
      'Brief {briefKey} is already with {agent}. Close that handoff first, or leave the Brief out.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/handoff-key-invalid': {
    message: 'This key does not work. Ask for a new prompt.',
    httpStatus: 401 as HttpStatusCode,
  },
  'projects/work-handoff-item-not-found': {
    message:
      'This handoff has no item with that number. Get /handoff to see its items.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/work-handoff-item-finished': {
    message:
      'Item {item} is already finished. Send finish again to replace its report, or go on with the next item.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/work-handoff-item-released': {
    message:
      'Item {item} was taken back. Stop work on it and go on with the next item.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/work-handoff-item-unavailable': {
    message:
      'Item {item} cannot start now. Say so in your final message and go on with the next item.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/request-too-large': {
    message: 'The request is too large. Send at most {limit} KB.',
    httpStatus: 413 as HttpStatusCode,
  },
  'projects/capability-unavailable': {
    message: '{capability} is not available in this edition of 876 Projects.',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/model-guide-applicability-required': {
    message:
      'A model guide must name at least one model developer, model family or model in its applicability.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/execution-parent-cycle': {
    message: 'Execution parent relationships cannot contain cycles.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/execution-max-depth': {
    message:
      'This delegation would exceed the maximum execution delegation depth.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/delegation-token-invalid': {
    message: 'The delegation token is invalid, expired, or revoked.',
    httpStatus: 401 as HttpStatusCode,
  },
  'projects/delegation-token-not-found': {
    message: 'The delegation token could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/delegation-capability-invalid': {
    message:
      'Delegated capabilities must be a subset of the launcher’s capabilities.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/delegation-execution-terminal': {
    message: 'Delegation tokens cannot be issued for terminal executions.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/delegation-source-conflict': {
    message:
      'This delegation source reference is already used by another execution.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/execution-report-final': {
    message: 'This report is immutable. Submit a new report to supersede it.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/execution-report-result-required': {
    message: 'A new final execution report requires a result.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/execution-source-conflict': {
    message:
      'This execution source reference is already used by another execution.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/execution-update-conflict': {
    message:
      'The execution changed since it was read. Refresh and retry the update.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/identity-immutable': {
    message:
      'Runtime identity is immutable once bound. Create a new execution to continue with a different model, harness or reasoning.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/development-link-run-mismatch': {
    message: 'The Run does not belong to the development link issue.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/development-link-execution-mismatch': {
    message:
      'The agent execution does not belong to the development link run and issue.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/execution-report-source-conflict': {
    message:
      'This report source reference already identifies different content.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/execution-report-supersession-invalid': {
    message:
      'A report can only supersede an existing report from the same execution.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/review-self-review': {
    message:
      'A review must come from someone other than the Execution it assesses.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/review-open-blocking-findings': {
    message:
      'An accepted verdict cannot carry open critical or major findings. Resolve or dismiss them, or use changes_requested.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/finding-not-found': {
    message: 'That finding does not exist or you cannot read it.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/finding-invalid-transition': {
    message: 'That finding cannot move from {from} to {to}.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/finding-verification-required': {
    message:
      'Marking a finding verified needs a Verification record or a note on what you ran.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/invalid-execution-route': {
    message: 'This route is not available for this harness.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/ai-catalog-seed-invalid': {
    message: 'The AI catalogue bootstrap dataset failed validation.',
    httpStatus: 500 as HttpStatusCode,
  },
  'projects/ai-catalog-seed-failed': {
    message:
      'The AI catalogue bootstrap could not be applied. No catalogue changes were committed.',
    httpStatus: 500 as HttpStatusCode,
  },
  'projects/ai-catalog-entry-not-found': {
    message: 'The requested AI catalogue entry could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/ai-family-cycle': {
    message:
      'A model family cannot be placed under itself or one of its descendants.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/verification-not-found': {
    message: 'The verification check could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/verification-provenance-invalid': {
    message:
      'Runtime telemetry cannot satisfy verification. Record verification from observed product evidence.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/runtime-observer-not-found': {
    message: 'The runtime observer could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/runtime-observer-conflict': {
    message:
      'A competing observer already owns this native session. One live observer owns one session.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/runtime-credential-invalid': {
    message: 'The runtime observer credential is invalid or revoked.',
    httpStatus: 401 as HttpStatusCode,
  },
  'projects/runtime-credential-expired': {
    message: 'The runtime observer credential has expired.',
    httpStatus: 401 as HttpStatusCode,
  },
  'projects/runtime-binding-invalid': {
    message: 'The runtime session binding is invalid for this event.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/runtime-cross-session-denied': {
    message:
      'Runtime events cannot be written across sessions, executions, or projects.',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/runtime-otlp-unsupported-media': {
    message:
      'The OTLP endpoint accepts application/x-protobuf only. Send JSON envelopes to /runtime/events.',
    httpStatus: 415 as HttpStatusCode,
  },
  'projects/runtime-otlp-empty': {
    message: 'The OTLP payload carried no valid log or span records.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/runtime-otlp-ambiguous': {
    message:
      'The OTLP payload decodes as both logs and traces. Send one signal per request.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/runtime-harness-unknown': {
    message:
      'The harness identity is missing or unrecognized. Send X-876-Harness or a known service.name.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/runtime-harness-version-unsupported': {
    message:
      'This harness version has no verified mapper. Unmapped versions never ingest silently.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/runtime-session-missing': {
    message: 'Every OTLP batch must carry exactly one native session identity.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/runtime-payload-too-large': {
    message: 'The runtime payload exceeds the per-request limit.',
    httpStatus: 413 as HttpStatusCode,
  },
  'projects/acceptance-criterion-not-found': {
    message: 'The acceptance criterion could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/dependency-cycle': {
    message: 'This dependency would create a planning cycle.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/run-immutable': {
    message: 'This run is closed and can no longer be changed.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/waiver-authorization-required': {
    httpStatus: 403,
    message:
      'Request an authorized operator waiver or satisfy the requirement.',
  },
  'projects/delivery-workflow-state-missing': {
    httpStatus: 409,
    message: 'Add an active workflow state in the requested Delivery category.',
  },
  'projects/completion-blocked': {
    message: 'This run cannot be completed yet.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/delivery-disabled': {
    message: 'The delivery module is disabled for this organization.',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/label-not-found': {
    message: 'The label could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/label-group-invalid': {
    message: 'The label group rules do not allow that change.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/label-archived': {
    message:
      'Restore this label before applying it to new work or updating it.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/label-group-conflict': {
    message:
      'Existing items would carry two labels of one group. Retry with resolve=keep-latest to remove the older ones.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/label-name-taken': {
    message: 'Another label already uses that name.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/work-item-type-not-found': {
    message: 'The work item type could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/work-item-type-key-taken': {
    message: 'Another work item type already uses that key.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/work-item-type-in-use': {
    message:
      'This work item type is still used by an issue or is the default for an active project.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/default-work-item-type-required': {
    message: 'A default work item type must remain configured.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/workflow-state-not-found': {
    message: 'The workflow state could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/workflow-state-invalid-for-team': {
    message: 'The workflow state is not available for this Team.',
    httpStatus: 400 as HttpStatusCode,
  },
  'projects/team-workflow-not-customized': {
    message: 'This Team uses the default workflow. Customize it first.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/workflow-state-replacement-required': {
    message: 'Choose a replacement state for the Issues in this state.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/workflow-state-replacement-invalid': {
    message: 'The replacement state must be another active state of this Team.',
    httpStatus: 400 as HttpStatusCode,
  },
  'projects/workflow-state-key-taken': {
    message: 'Another workflow state already uses that key.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/workflow-state-order-conflict': {
    message:
      'List all active workspace workflow states and send their IDs once each, in category order.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/workflow-state-in-use': {
    message: 'This workflow state is still used by an issue.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/default-workflow-state-required': {
    message: 'A default workflow state must remain configured.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/workflow-state-required': {
    message: 'At least one workflow state must remain active.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/goal-not-found': {
    message: 'The goal could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/goal-in-another-project': {
    message:
      "This Goal belongs to another project. Choose a Goal of the Issue's own project, or leave it out.",
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/goal-key-taken': {
    message: 'Another goal in this project already uses that key.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/goal-has-issues': {
    message:
      'This Goal still has {issueCount} live Issues. Clear their Goal first, or pass clearIssues: true to clear them and delete the Goal.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/invalid-parent-goal': {
    message:
      'Choose a top-level Goal in the same project as the parent. A Goal with children must stay at the top level.',
    httpStatus: 400 as HttpStatusCode,
  },
  'projects/goal-section-not-found': {
    message: 'The Goal section could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/goal-section-key-taken': {
    message: 'This Goal already has a section with that key.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/goal-criterion-not-found': {
    message: 'The Goal exit criterion could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/goal-dependency-not-found': {
    message: 'The Goal dependency could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/goal-dependency-exists': {
    message: 'This Goal dependency already exists.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/task-list-not-found': {
    message: 'The task list could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/cycle-not-found': {
    message: 'The cycle could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/cycle-has-assigned-issues': {
    message: 'Move or unassign all Issues before deleting this cycle.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/cycle-number-taken': {
    message: 'Another cycle already uses that number.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/custom-field-not-found': {
    message: 'The custom field could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/custom-field-key-taken': {
    message: 'Another custom field already uses that key.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/custom-field-value-invalid': {
    message: 'The custom field value does not match the field type.',
    httpStatus: 400 as HttpStatusCode,
  },
  'projects/custom-field-option-invalid': {
    message: 'The selected option is not declared for this custom field.',
    httpStatus: 400 as HttpStatusCode,
  },
  'projects/required-custom-field-missing': {
    message: 'Complete all required custom fields.',
    httpStatus: 400 as HttpStatusCode,
  },
  'projects/custom-module-not-found': {
    message: 'The custom module could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/custom-module-key-taken': {
    message: 'Another custom module already uses that key.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/custom-module-key-immutable': {
    message: 'The custom module key cannot be changed after creation.',
    httpStatus: 400 as HttpStatusCode,
  },
  'projects/custom-module-field-not-found': {
    message: 'The custom module field could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/custom-module-field-key-taken': {
    message: 'Another field in this module already uses that key.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/custom-module-status-not-found': {
    message: 'The custom module status could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/custom-module-status-key-taken': {
    message: 'Another status in this module already uses that key.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/custom-module-status-in-use': {
    message: 'This status is used by records and cannot be deleted.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/default-custom-module-status-required': {
    message: 'Each custom module requires exactly one default open status.',
    httpStatus: 400 as HttpStatusCode,
  },
  'projects/custom-module-record-not-found': {
    message: 'The custom module record could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/custom-module-link-not-found': {
    message: 'The custom module link could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/custom-module-link-exists': {
    message: 'This link already exists.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/custom-module-link-invalid': {
    message: 'The link target is invalid.',
    httpStatus: 400 as HttpStatusCode,
  },
  'projects/custom-module-forbidden': {
    message: 'Your role cannot access this custom module.',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/dashboard-widget-not-found': {
    message: 'The dashboard widget could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/layout-not-found': {
    message: 'The layout could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/layout-required-fields': {
    message: 'The active layout requires additional fields.',
    httpStatus: 400 as HttpStatusCode,
  },
  'projects/layout-field-disabled': {
    message: 'The active layout does not allow changing this field.',
    httpStatus: 400 as HttpStatusCode,
  },
  'projects/issue-template-fields-required': {
    message: 'This issue template requires: {fields}.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/template-not-found': {
    message: 'The project template could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/template-key-taken': {
    message: 'Another template already uses that key.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/invalid-template-key': {
    message: 'A template key must be kebab-case, starting with a letter.',
    httpStatus: 400 as HttpStatusCode,
  },
  'projects/invalid-template-definition': {
    message: 'The template definition is invalid.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/template-missing-references': {
    message:
      'Some types, states, or labels in the template are missing from this workspace.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/template-dependency-cycle': {
    message: 'The template dependencies would create a scheduling cycle.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/preset-not-found': {
    message: 'The requested work structure preset could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/issue-relation-not-found': {
    message: 'The issue relation could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/issue-relation-exists': {
    message: 'These issues are already linked with that relation type.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/issue-duplicate-invalid': {
    message:
      'That issue is already a duplicate of another issue and cannot be the canonical issue.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/issue-reorder-invalid': {
    message: 'Choose a position between issues in the same list.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/issue-dependency-not-found': {
    message: 'The issue dependency could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/issue-dependency-exists': {
    message: 'This dependency already exists.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/baseline-not-found': {
    message: 'The baseline could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/issue-dependency-date-conflict': {
    message:
      'These planned dates would create or worsen a dependency conflict.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/issue-dependency-order-unconfirmed': {
    message:
      'This status change goes against the order its dependencies set. Confirm to change it anyway.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/issue-dependency-order-blocked': {
    message:
      'This status change goes against the order its dependencies set, and this workspace does not allow that.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/issue-dependency-cycle': {
    message: 'This dependency would create a scheduling cycle.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/project-dependency-not-found': {
    message: 'The project dependency could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/project-dependency-exists': {
    message: 'This project dependency already exists.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/project-dependency-cycle': {
    message: 'This dependency would create a dependency cycle.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/project-dependency-self-link': {
    message: 'A project cannot depend on itself.',
    httpStatus: 400 as HttpStatusCode,
  },
  'projects/issue-self-link': {
    message: 'An issue cannot be linked to itself.',
    httpStatus: 400 as HttpStatusCode,
  },
  'projects/comment-not-found': {
    message: 'The comment could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/comment-not-owned': {
    message: 'You can only change your own comments.',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/member-not-found': {
    message: 'That person is not a member of this project.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/member-exists': {
    message: 'That person is already a member of this project.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/project-collaborator-not-found': {
    message: 'The Project collaborator could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/project-lead-collaborator-required': {
    message: 'The current Project lead must remain a lead collaborator.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/project-revision-conflict': {
    message: 'This project changed while it was being edited. Reload it first.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/project-team-has-open-issues': {
    message:
      'This Team still has open Issues in the Project. Move or close them before removing the Team.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/invalid-project-lead': {
    message: 'The Project lead must be an active workspace member.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/invalid-project-logo': {
    message: 'Choose a valid PNG, WebP or SVG image up to 256 KB.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/project-logo-unavailable': {
    message: 'The project logo is unavailable.',
    httpStatus: 503 as HttpStatusCode,
  },
  'projects/invalid-request': {
    message: 'The request could not be processed.',
    httpStatus: 400 as HttpStatusCode,
  },
  'projects/issue-parent-self': {
    message: 'An issue cannot be its own parent.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/issue-parent-not-found': {
    message: 'The parent issue could not be found or is archived.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/issue-parent-type-invalid': {
    message:
      'parentIssue must have a higher hierarchy level than the child issue.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/issue-parent-team-mismatch': {
    message: 'The parent and child issues must belong to the same Team.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/issue-parent-cycle': {
    message: 'This parent would create an issue hierarchy cycle.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/unauthorized': {
    message: 'This request is missing valid credentials.',
    httpStatus: 401 as HttpStatusCode,
  },
  'projects/forbidden': {
    message: 'This credential does not have permission for that operation.',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/rate-limited': {
    message: 'Too many requests. Please slow down and try again.',
    httpStatus: 429 as HttpStatusCode,
  },
  'projects/integration-client-not-found': {
    message: 'The integration client could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/webhook-endpoint-not-found': {
    message: 'The webhook endpoint could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/webhook-delivery-not-found': {
    message: 'The webhook delivery could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/webhook-url-blocked': {
    message: 'That webhook URL is not allowed.',
    httpStatus: 400 as HttpStatusCode,
  },
  'projects/import-job-not-found': {
    message: 'The import job could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/import-job-not-ready': {
    message: 'The import job is not ready for that operation.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/import-privacy-widened': {
    message:
      'The import would give wider access than the source Linear Team allows.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/sign-in-unavailable': {
    message:
      'The identity provider could not be reached or rejected the request.',
    httpStatus: 502 as HttpStatusCode,
  },
  'projects/linear-unavailable': {
    message: 'Linear could not be reached or returned an unexpected response.',
    httpStatus: 502 as HttpStatusCode,
  },
  'projects/linear-unauthorized': {
    message: 'Linear rejected the API key or token.',
    httpStatus: 400 as HttpStatusCode,
  },
  'projects/import-too-large': {
    message: 'The import payload exceeds the 5 MB limit.',
    httpStatus: 413 as HttpStatusCode,
  },
  'projects/import-parse-failed': {
    message: 'The import payload could not be parsed.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/external-work-item-not-found': {
    message: 'The external work item relationship could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/github-installation-missing': {
    message:
      'A workspace administrator must register this GitHub App installation before connecting repositories.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/github-not-configured': {
    message: 'GitHub App integration is not configured.',
    httpStatus: 503 as HttpStatusCode,
  },
  'projects/github-repository-not-connected': {
    message: 'Connect an authorized GitHub repository first.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/github-repository-selection-required': {
    message: 'Select an associated repository explicitly.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/github-repository-unauthorized': {
    message: 'The installation cannot access this repository.',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/github-permission-required': {
    message: 'The GitHub installation needs Issues access for this operation.',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/github-issue-not-found': {
    message: 'The GitHub issue is unavailable or does not exist.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/github-type-mapping-required': {
    message:
      'Select a formal Bug, Feature or Task type or configure a mapping.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/github-publication-disabled': {
    message: 'GitHub publication is disabled for this project.',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/github-sensitive-content': {
    message: 'Sensitive work cannot be published through normal GitHub issues.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/github-formal-document-required': {
    message: 'Provide reviewed formal issue content before publication.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/github-possible-duplicates': {
    message:
      'Review possible duplicate issues and link existing work or explicitly continue.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/github-external-issue-already-linked': {
    message: 'This GitHub issue is already mapped to another work item.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/github-publication-pending': {
    message:
      'A publication is active or its remote result is uncertain. Retry recovery; do not create another issue.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/github-publication-conflict': {
    message:
      'GitHub content changed. Review current content before an explicit overwrite.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/github-unavailable': {
    message: 'GitHub is temporarily unavailable. Retry the operation.',
    httpStatus: 502 as HttpStatusCode,
  },
  'projects/github-rate-limited': {
    message: 'GitHub rate limit reached. Retry after its limit resets.',
    httpStatus: 429 as HttpStatusCode,
  },
  'projects/github-invalid-response': {
    message: 'GitHub returned an unexpected response.',
    httpStatus: 502 as HttpStatusCode,
  },
  'projects/github-validation-failed': {
    message: 'GitHub rejected the requested issue metadata.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/github-integration-removed': {
    message:
      'The GitHub installation or repository was removed or suspended. History is retained; reinstall the App to resume provider writes.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/github-pull-request-not-found': {
    message: 'The GitHub pull request is unavailable or does not exist.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/github-branch-exists': {
    message: 'A branch with that name already exists in the repository.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/github-webhook-too-large': {
    message: 'The webhook payload exceeds the size limit.',
    httpStatus: 413 as HttpStatusCode,
  },
  'projects/github-user-link-conflict': {
    message:
      'That Projects user or GitHub account is already linked in this workspace.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/github-user-link-not-found': {
    message: 'The GitHub user link could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/github-merge-disabled': {
    message:
      'Merging from Projects is turned off for this repository. Enable it in the GitHub settings for the Project.',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/github-user-link-required': {
    message:
      'Your account is not linked to a GitHub account. Ask a workspace admin to link it before merging.',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/github-write-permission-required': {
    message:
      'GitHub does not give your linked account write access to this repository.',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/github-merge-blocked': {
    message: 'This pull request is not ready to merge.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/github-merge-head-changed': {
    message:
      'The pull request changed since you loaded it. Review the new commits and try again.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/github-merge-not-allowed': {
    message:
      'GitHub refused the merge because the pull request is not mergeable. Open it on GitHub for details.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/github-merge-method-not-allowed': {
    message: 'The repository does not allow that merge method.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/github-public-repo-acknowledgement-required': {
    message:
      'Two-way sync on a public repository requires explicit acknowledgement.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/database-busy': {
    message: 'The database is temporarily busy. Retry shortly.',
    httpStatus: 503 as HttpStatusCode,
  },
  'projects/internal-error': {
    message: 'Something went wrong. Please try again.',
    httpStatus: 500 as HttpStatusCode,
  },
  'projects/identity-unavailable': {
    message: 'Access could not be verified. Try again shortly.',
    httpStatus: 503 as HttpStatusCode,
  },
  'projects/event-not-found': {
    message: 'The event could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/attendee-not-found': {
    message: 'That person is not attending this event.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/attendee-exists': {
    message: 'That person is already attending this event.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/reminder-not-found': {
    message: 'The reminder could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/reminder-forbidden': {
    message: 'You can only view or change your own reminders.',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/time-entry-not-found': {
    message: 'The time entry could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/timer-not-found': {
    message: 'There is no running timer for this user.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/timer-conflict': {
    message: 'Another timer operation is already in progress for this user.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/time-entry-forbidden': {
    message: 'You can only change your own time entries.',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/time-entry-locked': {
    message: 'This time entry is locked by its timesheet.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/timesheet-not-found': {
    message: 'The timesheet could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/timesheet-forbidden': {
    message: 'Only the timesheet owner can perform this action.',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/timesheet-self-approval': {
    message: 'The submitter cannot approve their own timesheet.',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/timesheet-note-required': {
    message: 'A note is required to reject a timesheet.',
    httpStatus: 400 as HttpStatusCode,
  },
  'projects/timesheet-transition-invalid': {
    message: 'This timesheet cannot move from its current status.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/billing-config-not-found': {
    message: 'The billing configuration for this project could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/budget-not-found': {
    message: 'The budget could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/rate-not-found': {
    message: 'The rate could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/invoice-customer-missing': {
    message:
      'Configure a billing customer for this project before drafting an invoice.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/invoice-currency-missing': {
    message:
      'Configure a currency for the linked Billing project before drafting an invoice.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/nothing-to-invoice': {
    message:
      'There are no approved, unbilled, billable time entries in this period.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/invoice-has-unpriced-entries': {
    message: 'Some entries have no matching rate and cannot be priced.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/entries-already-billed': {
    message: 'These entries were already billed under different invoices.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/billing-unavailable': {
    message: 'The billing service could not create the invoice draft.',
    httpStatus: 502 as HttpStatusCode,
  },
  'projects/capacity-not-found': {
    message: 'The member capacity could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/capacity-overlap': {
    message: 'This member already has capacity covering that period.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/invalid-period': {
    message: 'The report period is invalid. The end must be after the start.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/transition-not-allowed': {
    message: 'This state change is not allowed by the workflow blueprint.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/transition-requirements-unmet': {
    message:
      'This transition requires additional fields, a comment, or a permission.',
    httpStatus: 400 as HttpStatusCode,
  },
  'projects/automation-rule-not-found': {
    message: 'The automation rule could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/automation-subject-not-found': {
    message: 'The automation subject could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/notification-not-found': {
    message: 'The notification could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/initiative-not-found': {
    message: 'Initiative not found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/initiative-revision-conflict': {
    message:
      'This initiative changed while it was being edited. Reload it first.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/initiative-parent-cycle': {
    message: 'An initiative cannot be moved under itself or its descendants.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/initiative-depth-exceeded': {
    message: 'Initiatives can be nested at most five levels deep.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/initiative-project-already-attached': {
    message: 'This project is already attached to the initiative.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/initiative-project-not-attached': {
    message: 'This project is not attached to the initiative.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/invalid-initiative-owner': {
    message: 'The owner must be an active Projects user.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/subject-not-supported': {
    message: 'This subject type is not supported yet.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/status-update-not-found': {
    message: 'The update could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/status-update-comment-not-found': {
    message: 'The update comment could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/resource-pin-not-found': {
    message: 'The resource could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/list-view-not-found': {
    message: 'The view could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/list-view-conflict': {
    message: 'Someone else changed this view. Reload it and try again.',
    httpStatus: 409 as HttpStatusCode,
  },
  'views/invalid-filter': {
    message: 'This filter is invalid.',
    httpStatus: 400 as HttpStatusCode,
  },
  'views/unknown-field': {
    message: 'This list has no such field.',
    httpStatus: 400 as HttpStatusCode,
  },
  'views/disallowed-operator': {
    message: 'That comparison does not apply to this field.',
    httpStatus: 400 as HttpStatusCode,
  },
  'views/invalid-value': {
    message: 'A filter value is invalid.',
    httpStatus: 400 as HttpStatusCode,
  },
  'views/max-depth-exceeded': {
    message: 'This filter is nested too deeply.',
    httpStatus: 400 as HttpStatusCode,
  },
  'views/max-conditions-exceeded': {
    message: 'This filter has too many conditions.',
    httpStatus: 400 as HttpStatusCode,
  },
  'views/missing-context': {
    message: 'This view needs a signed-in user.',
    httpStatus: 400 as HttpStatusCode,
  },
  'views/invalid-sort': {
    message: 'This list cannot be sorted that way.',
    httpStatus: 400 as HttpStatusCode,
  },
  'views/invalid-query': {
    message: 'These list options cannot be combined.',
    httpStatus: 400 as HttpStatusCode,
  },
  'projects/saved-view-not-found': {
    message: 'The view could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/discussion-not-found': {
    message: 'The post could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/discussion-post-not-found': {
    message: 'The reply could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/discussion-locked': {
    message: 'Replies are turned off for this post.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/discussion-post-forbidden': {
    message: 'Only the reply author can change this reply.',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/plan-revision-not-found': {
    message: 'The plan revision could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/plan-feedback-not-found': {
    message: 'The plan feedback could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/plan-revision-conflict': {
    message:
      'The plan changed since it was read. Re-read the plan and retry with the current revision.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/issue-revision-conflict': {
    message:
      'The issue changed since it was read. Reload it and retry with the current revision.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/bulk-issue-update-invalid': {
    message: 'One or more issues could not be updated.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/invalid-issue-filter': {
    message: 'This issue filter is invalid. Remove the filter and try again.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/artifact-not-found': {
    message: 'The artifact could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/artifact-version-not-found': {
    message: 'That artifact version does not exist.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/artifact-revoked': {
    message: 'The artifact was revoked. Its stored fallback still renders.',
    httpStatus: 410 as HttpStatusCode,
  },
  'projects/artifact-source-too-large': {
    message: 'The artifact source exceeds the 1 MiB limit.',
    httpStatus: 413 as HttpStatusCode,
  },
  'projects/artifact-upload-failed': {
    message: 'The artifact upload could not be verified.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/artifact-stale-version': {
    message:
      'A newer artifact version exists. Re-read the artifact and retry with the current version.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/attachment-link-not-found': {
    message: 'The attachment link could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/record-attachment-not-found': {
    message: 'The record attachment could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/record-attachment-too-large': {
    message: 'The attachment exceeds the retrievable size limit.',
    httpStatus: 413 as HttpStatusCode,
  },
  'projects/record-attachment-unsupported-type': {
    message: 'This attachment type cannot be inspected inline.',
    httpStatus: 415 as HttpStatusCode,
  },
  'projects/record-attachment-not-ready': {
    message: 'The attachment is still processing. Retry once it is ready.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/record-attachment-unavailable': {
    message: 'The attachment bytes are temporarily unavailable.',
    httpStatus: 502 as HttpStatusCode,
  },
  // Literal contract code (not the projects/ namespace): the agent
  // pagination contract names invalid_cursor explicitly.
  invalid_cursor: {
    message: 'The attachment cursor is invalid or belongs to another request.',
    httpStatus: 400 as HttpStatusCode,
  },
  'projects/client-grant-not-found': {
    message: 'This project is not shared with that user.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/client-grant-exists': {
    message: 'This project is already shared with that user.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/portal-access-not-found': {
    message: 'This project is not shared with that contact.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/portal-forbidden': {
    message: 'This shared project does not include that section.',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/not-found': {
    message: 'Not found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/account-not-found': {
    message: 'Account not found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/ai-plan-not-found': {
    message: 'Plan not found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/ai-plan-shared': {
    message: "Shared plans can't be changed. Create a private plan instead.",
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/subscription-not-found': {
    message: 'Subscription not found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/subscription-conflict': {
    message: 'This subscription changed while it was being edited. Retry.',
    httpStatus: 409 as HttpStatusCode,
  },
} as const satisfies Record<
  string,
  { message: string; httpStatus: HttpStatusCode }
>

export type ProjectsErrorCode = keyof typeof PROJECTS_ERRORS

export type ProjectsError = {
  code: ProjectsErrorCode
  message: string
  httpStatus: HttpStatusCode
  description?: string
  param?: string
  blockers?: CompletionBlocker[]
  details?: Record<string, unknown>
}

export type ErrorOptions = {
  message?: string
  params?: Record<string, string | number>
  reason?: string
  param?: string
  description?: string
  blockers?: CompletionBlocker[]
  details?: Record<string, unknown>
}

export function getError(
  code: ProjectsErrorCode,
  options?: ErrorOptions
): ProjectsError {
  const definition = PROJECTS_ERRORS[code]
  let message: string = options?.message ?? definition.message
  const params = {
    ...options?.params,
    ...(options?.reason !== undefined ? { reason: options.reason } : {}),
  }
  for (const [key, value] of Object.entries(params)) {
    message = message.replaceAll(`{${key}}`, String(value))
  }
  return {
    code,
    message,
    httpStatus: definition.httpStatus,
    ...(options?.param ? { param: options.param } : {}),
    ...(options?.description ? { description: options.description } : {}),
    ...(options?.blockers ? { blockers: options.blockers } : {}),
    ...(options?.details ? { details: options.details } : {}),
  }
}

export function projectsError(
  code: ProjectsErrorCode,
  options?: ErrorOptions
): ProjectsError {
  return getError(code, options)
}

export function isProjectsError(value: unknown): value is ProjectsError {
  return (
    typeof value === 'object' &&
    value !== null &&
    'code' in value &&
    typeof (value as Record<string, unknown>).code === 'string' &&
    'message' in value &&
    typeof (value as Record<string, unknown>).message === 'string' &&
    'httpStatus' in value &&
    typeof (value as Record<string, unknown>).httpStatus === 'number'
  )
}
