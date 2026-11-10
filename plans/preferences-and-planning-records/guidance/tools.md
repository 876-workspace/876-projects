# MCP tool and parameter descriptions

Install each `description` string exactly as given, into the tool registration (`mcp/src/tool-definitions.ts`, `mcp/src/guidance-tools.ts`, or the module the brief names) and into `.describe(...)` for parameters (`mcp/src/schemas.ts` or the module the brief names). Where a tool exists, the text **replaces** its current description. Tool profiles: "agent" means the default agent profile (`mcp/src/tool-policy.ts`), "orchestrator" the orchestrator profile, "full" the full profile only.

## Phase 01: preferences

### `preferences_resolve` (new; read; profiles: full)

Description:

`Show the effective organization, team, project and personal settings for a project, with where each value comes from and whether it is locked. Settings fill gaps in your own instructions; enforced settings (allowed models, disabled features, budgets) apply regardless. guidance_resolve already returns the settings agents need; use this tool to inspect them.`

Parameters:

| Name      | Type               | Description                                                                    |
| --------- | ------------------ | ------------------------------------------------------------------------------ |
| `project` | string, optional   | `Project id or key whose settings to resolve; omit for organization settings.` |
| `teamIds` | string[], optional | `Teams whose settings apply in addition to the project's lead team.`           |
| `keys`    | string[], optional | `Only these setting keys, for example planning.repoStorage.`                   |

Text result: one line per setting, `{key} = {value} ({source}{lockedSuffix})`, where `{lockedSuffix}` is `, locked by {lockedBy}` when `lockedBy` is set and empty otherwise. `{value}` is `JSON.stringify(value)`.

## Phase 02: model guidance and guidance resolution

### `guidance_resolve` (existing; description replaced)

`Resolve the guidance and settings that apply to your work: call it at startup and at role, topology, resume, verification or reconciliation boundaries. Your Execution selects harness and model guidance; pass model if you have no Execution. When you plan delegation, pass targets (harness and model of each candidate worker) to get each one's guidance before you write its Brief. No guidance for a target is a normal empty result. Use mode catalog for published discovery; pass paths to narrow guidance to the files you touch and teamIds to add guidance from other teams. Guidance failures stay visibly degraded and never block authorized work.`

New parameters (added to `guidanceResolveInputSchema` in `sdk/src/types/guidance.ts`):

| Name      | Type                                                     | Description                                                                                                                |
| --------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `model`   | string, optional (1–200)                                 | `Your model identifier when no Execution is known, for example claude-sonnet-5-5; ignored when the Execution has a model.` |
| `targets` | array (max 10) of `{ harness?: string; model?: string }` | `Candidate workers you plan to delegate to; each gets its own resolved model and guidance in targets.`                     |

### `brief_context` (existing; description replaced)

`Worker entry point. Returns your assignment (Brief, Issues, Decisions, scope, verification, docs requirements, earlier attempts, the report contract and any guidance for your model) and records you as an attempt on the Brief. Call it first.`

## Phase 03: report contracts

### `execution_report_submit` (existing; description replaced)

`Attach a written report to a session Execution and its Run, never a new Issue. Set execution to the session id. Delegated units submit status=final with result before session_end. The report follows the report contract from brief_context; use headings that fit the work. The result lists anything the contract expects that the report seems to lack: fix it with a new submission if it matters, it never blocks. Retrying the same sourceRef returns the existing report. Requires projects:write.`

## Phase 04: decisions

### `decisions_create` (existing; description replaced)

`Record one choice as a Decision for a Plan, Plan phase or Run (phase wins over plan). Give the context that made the choice necessary, the decision stated so it can be checked, the rationale, the alternatives you rejected and the consequences. Decisions in a Plan are numbered D01, D02, … in order. Agents propose; whether an agent may accept depends on the project's decision approval setting. Link the Decision to what it governs with references. Requires the projects:write scope.`

New and changed parameters (`decisionsCreateSchema`, `mcp/src/schemas.ts`):

| Name                   | Type                                 | Description                                                                             |
| ---------------------- | ------------------------------------ | --------------------------------------------------------------------------------------- |
| `contextMarkdown`      | string, optional (≤ 50000)           | `The problem, evidence and constraints that made this choice necessary.`                |
| `decisionMarkdown`     | string (existing)                    | `What was chosen, stated so it can be checked.`                                         |
| `rationaleMarkdown`    | string, optional (existing)          | `Why this option over the alternatives.`                                                |
| `alternatives`         | array (≤ 20) of `{ option, reason }` | `Options you rejected, each with the reason.`                                           |
| `consequencesMarkdown` | string, optional (≤ 50000)           | `What follows from this choice, including costs and limits.`                            |
| `references`           | array (≤ 50) of reference input      | `Records and code this Decision governs or relates to; see decision_references_update.` |

### `decisions_update` (existing; description replaced)

`Update a Decision. Editing its text creates a new revision; changing the choice itself should supersede it instead: create the new Decision, then set supersededById here. Accepting or rejecting follows the project's decision approval setting. Requires the projects:write scope.`

New parameters: `contextMarkdown`, `alternatives`, `consequencesMarkdown` (same descriptions as `decisions_create`), and:

| Name           | Type                     | Description                                              |
| -------------- | ------------------------ | -------------------------------------------------------- |
| `revisionNote` | string, optional (≤ 500) | `What this edit changed, shown in the Decision history.` |

### `decisions_get` (existing; description replaced)

`Retrieve one Decision with its status, rationale, alternatives, consequences, current revision, and what it references and is referenced by.`

### `decisions_list` (existing; description replaced)

`List Decisions for a Run, a Plan, a Plan phase or a whole project. Provide run, plan, phase or project; filter project lists by status.`

New parameters: `project` (`Project id or key; lists every Decision in the project.`), `status` (`Only Decisions with these statuses; project lists default to all.`).

### `decision_references_update` (new; write; profiles: agent, orchestrator, full)

`Add or remove links between a Decision and what it governs: Plans, phases, Briefs, Issues, Goals, doc pages, software entities, code paths (repository and path glob), pull requests or other Decisions. A link records how they relate: governs, implements, documents, supports or conflicts-with. Requires the projects:write scope.`

Parameters:

| Name       | Type                                                                               | Description                                                                                                                                                                         |
| ---------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `decision` | string                                                                             | `Decision id, or a plan-scoped number such as D04 together with plan.`                                                                                                              |
| `plan`     | string, optional                                                                   | `Plan id or key, required when decision is a number such as D04.`                                                                                                                   |
| `add`      | array (≤ 50) of `{ targetType, targetId, targetBlockId?, relation, pinRevision? }` | `Links to add. targetType is plan, phase, brief, issue, goal, doc, software-entity, code-path, pull-request or decision. For code-path, targetId is "<repository id>:<path glob>".` |
| `remove`   | array (≤ 50) of `{ targetType, targetId, relation }`                               | `Links to remove.`                                                                                                                                                                  |

### `decision_references_list` (new; read; profiles: agent, orchestrator, full)

`List links of one Decision, or find the Decisions that apply to a record or file. Pass decision to see what it governs; pass targetType and targetId (for example a doc page, an Issue, or code-path "<repository id>:<path>") to see which Decisions apply to it.`

Parameters: `decision` (optional; as above), `plan` (optional), `targetType` (optional), `targetId` (optional), `relation` (optional; `Only links with this relation.`).

### `decision_history` (new; read; profiles: full)

`List the revisions of a Decision with who changed it, when and why, and the supersede chain before and after it.`

Parameters: `decision`, `plan` (as above).

### `decision_impact_get` (new; read; profiles: orchestrator, full)

`List what may need review because of a Decision: linked doc pages, open Briefs, Issues, software entities, code paths and Decisions that conflict with it. Nothing is changed. Use it before superseding or rejecting an accepted Decision.`

Parameters: `decision`, `plan` (as above).

## Phase 05: briefs

### `briefs_create` (existing; description replaced)

`Create a worker Brief: kind (defaults to implementation), size (small, medium or large), scope, forbidden paths, and optionally a parent Brief when this Brief implements part of a larger one. Size small means a less capable model can do it: every step names its file and function and ends with a check. Pass only its id to the worker, which calls brief_context. Executed instructions and kind are immutable; create a new Brief when the assignment changes. Requires projects:write.`

New parameters:

| Name             | Type                                     | Description                                                                                         |
| ---------------- | ---------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `size`           | `small` \| `medium` \| `large`, optional | `How much judgment and context the Brief needs; routing refuses models that cannot take this size.` |
| `parentBriefId`  | string, optional                         | `The larger Brief this Brief implements part of.`                                                   |
| `parentSections` | string[] (≤ 20), optional                | `Headings of the parent Brief sections this Brief implements, exactly as written in the parent.`    |

### `briefs_update` (existing; description replaced)

`Update a Brief, including its kind and size before execution starts. Requires the projects:write scope.`

## Phase 07: planning folders

### `plan_import` (new; write; profiles: orchestrator, full)

`Import a planning folder (plan.md, briefs, decisions, reports) into 876 as a Plan with phases, Briefs, Decisions and Execution Reports. Repeating an import updates what changed and never duplicates. Records edited in 876 since the last import are reported as conflicts, not overwritten. Files are never deleted. Requires projects:write.`

Parameters:

| Name      | Type                                 | Description                                                                                   |
| --------- | ------------------------------------ | --------------------------------------------------------------------------------------------- |
| `project` | string                               | `Project id or key that owns the Plan.`                                                       |
| `files`   | array (≤ 500) of `{ path, content }` | `Every file of the folder, with paths relative to the folder (for example briefs/01-api.md).` |
| `issue`   | string, optional                     | `Issue the Plan's Run belongs to; created from plan.md when omitted.`                         |
| `dryRun`  | boolean, optional                    | `Report what would be created, updated and staged without writing.`                           |

## Phase 08: usage

### `usage_summary` (new; read; profiles: orchestrator, full)

`Show token use and estimated cost, grouped by day, model, harness, project, user or Run, and the latest subscription limit readings per harness. Estimates use public model prices and are not your bill. Use it to plan how many workers to run and on which models.`

Parameters: `since` (`Start date, YYYY-MM-DD.`), `until` (`End date, YYYY-MM-DD; defaults to today.`), `groupBy` (`day, model, harness, project, user or run; defaults to model.`), `project` (`Only this project.`), `run` (`Only this Run.`).

## Phase 09: attribution and Run titles

### `runs_create` (existing; description replaced)

`Start a Run for an issue. Give it a title that says its outcome, never "Run 1". executionPattern is required: use direct for one implementer, orchestrated for delegated workers, parallel for peer workers, continued for a real continuation, or mixed when topology combines or changes. Repeating a create with the same sourceRef returns the existing run. Requires the projects:write scope.`

`title` parameter: `What the Run delivers, in plain words; shown wherever the Run appears.` (required).

### `code_attribution_get` (new; read; profiles: agent, orchestrator, full)

`Show which agent sessions changed a file or which files an agent session changed: harness, model, Brief, Run and commit for each change. Pass path (with repository) for a file's history, or execution for one session's changes.`

Parameters: `repository` (`Repository id; required with path.`), `path` (`File path relative to the repository root.`), `execution` (`Execution id.`), `limit` (`Maximum entries; default 50.`).
