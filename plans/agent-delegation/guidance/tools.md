# MCP tool and parameter descriptions

Installs into: the tool registrations in `mcp/src/*.ts` (and their `describe()` strings). Each phase installs the tools it adds or changes. Keep descriptions exactly as written; they are part of the context every agent loads, so they are deliberately short.

---

## `delegate` (new, Phase 05)

Description: Hand work to another agent. 876 creates or reuses the Brief, checks the environment without calling a model, picks a healthy model route, launches the worker, watches its process and files a recovery report if the worker leaves none. Returns at once (mode async) or when the child finishes (mode wait).

| Parameter          | Description                                                                                                         |
| ------------------ | ------------------------------------------------------------------------------------------------------------------- |
| `task`             | What the worker should achieve, in full. Becomes the Brief when brief is omitted.                                   |
| `brief`            | Existing Brief id to work on. For a retry, add continuationNote.                                                    |
| `title`            | Short Brief title; defaults to the start of task.                                                                   |
| `role`             | implementer (default), researcher, reviewer, verifier, planner or documenter. Selects the routing order.            |
| `target`           | Optional route: a profile name, or harness with model and effort. Omit to use the first healthy route for the role. |
| `cwd`              | Working directory for the worker; defaults to yours.                                                                |
| `issue`            | Issue key or id the new Brief's work belongs to.                                                                    |
| `scopePaths`       | Globs the worker may edit.                                                                                          |
| `forbiddenPaths`   | Globs the worker must not edit.                                                                                     |
| `after`            | Child task ids that must finish before this worker starts.                                                          |
| `mode`             | async (default) returns immediately; wait returns when the child finishes or timeoutMs passes.                      |
| `timeoutMs`        | Wait limit for mode wait (default 600000, max 1800000). A timeout never cancels the child.                          |
| `maxRuntimeMs`     | Hard limit on the worker's total runtime; 876 stops it when exceeded.                                               |
| `continuationNote` | For a retry: what is done, what is left, what to avoid.                                                             |
| `install`          | Run the project's frozen dependency install first when dependencies are missing.                                    |
| `clientRequestId`  | Idempotency key; repeating a request with it returns the same child.                                                |

## `delegation_status` (new, Phase 05)

Description: Show your delegated children, or one of them, with process status, work result, review state, report and the next step.

| Parameter | Description                                            |
| --------- | ------------------------------------------------------ |
| `taskId`  | Child task (Execution) id. Omit for all your children. |

## `delegation_wait` (new, Phase 05)

Description: Block until a child finishes, or until timeoutMs passes. A timeout never cancels the child.

| Parameter   | Description                                |
| ----------- | ------------------------------------------ |
| `taskId`    | Child task id to wait for.                 |
| `any`       | Return when any of your children finishes. |
| `timeoutMs` | Default 600000, max 1800000.               |

## `delegation_cancel` (new, Phase 05)

Description: Stop a worker that 876 launched. A worker you launched yourself, or one T3 Code runs, must be stopped where it runs.

| Parameter | Description                               |
| --------- | ----------------------------------------- |
| `taskId`  | Child task id.                            |
| `reason`  | Why it is stopped; recorded on the child. |

## `brief_context` (changed, Phase 03)

Description: Worker entry point. Returns your assignment (Brief, Issues, Decisions, scope, verification, docs requirements and earlier attempts) and records you as an attempt on the Brief. Call it first.

| Parameter | Description                                     |
| --------- | ----------------------------------------------- |
| `brief`   | Brief id from your prompt or PROJECTS_BRIEF_ID. |

(Keep any other existing parameters with their current descriptions.)

## `route_health_list` (new, Phase 05)

Description: List suspended model routes (quota, login, invalid model) with their reset times, and routes restored in the last 24 hours.

| Parameter | Description              |
| --------- | ------------------------ |
| `harness` | Optional harness filter. |

## `runtime_capabilities_get` (new, Phase 09)

Description: Show which runtime features this 876 Projects edition offers: session transcript upload, remote continue and cloud runners.

(No parameters.)

## `session_start` (changed description, Phase 03)

Description: Start tracked work when you have no session yet. Hooks, launchers and brief_context usually create it for you; use the session id you were given instead of starting another.

(Replace the sentence "Pre-create worker sessions with parent only without native hooks or a launcher. Launch other harnesses through eight76 agent run; it creates the child." wherever it appears in parameter or result text with: "To give another agent work, use delegate or launch it with the Brief id in its prompt.")

## `orchestration_status` (removed, Phase 08)

Replaced by `delegation_status`, which returns the same children with process status, work result and review state. Remove the tool and its tool-policy entries; update tests.


## `session_start` parameter `parent` (Phase 07)

`Session id of the agent that launched you. Records who delegated the work; your Run comes from your Brief, else the parent's Run.`
