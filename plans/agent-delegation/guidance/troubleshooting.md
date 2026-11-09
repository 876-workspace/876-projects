# Troubleshooting artifacts (new)

Installs into: a new `troubleshooting` array in `sdk/src/guidance/seed.ts`, mapped like the other arrays with `kind: 'troubleshooting'`, `enforcement: 'recommended'`, `applicability: { tools, errorCodes }`, `bodyMarkdown = [summary, ...rules].join('\n\n')`, `card: { summary, rules }`, `changeSummary: 'Add delegation troubleshooting'`. The MCP attaches at most one matching card to a failed tool result per session and revision (`mcp/src/live-guidance.ts`). They arrive as drafts on seed; the user publishes them.

Each card is within 120 words.

---

## `projects/troubleshooting/delegate-environment`

Name: Worker environment not ready
Applicability: tools `delegate`; errorCodes `projects/workspace-missing`, `projects/workspace-not-installed`, `projects/mcp-unavailable`

Summary: The worker's environment is not ready. Nothing was launched and no model was called.

Rules:

- workspace-not-installed: run the project's install command in that directory, or delegate again with install: true.
- mcp-unavailable: run eight76 doctor and fix what it reports; never rebuild 876 tools from inside a worker.
- workspace-missing: pass an existing cwd.

## `projects/troubleshooting/delegate-harness`

Name: Harness, model or access mode unavailable
Applicability: tools `delegate`; errorCodes `projects/invalid-model`, `projects/harness-unavailable`, `projects/auth-required`, `projects/access-unsupported`

Summary: The chosen harness, model or access mode cannot run here. Nothing was launched.

Rules:

- invalid-model: choose one of the listed model ids; never guess model names.
- auth-required: ask the user to log that harness in; never read or copy credentials.
- harness-unavailable or access-unsupported: choose another profile, or delegate without a target.

## `projects/troubleshooting/route-suspended`

Name: Model route suspended
Applicability: tools `delegate`; errorCodes `projects/route-suspended`

Summary: This model route hit a quota or login failure and is suspended until its reset time.

Rules:

- Delegate without a target to use the next healthy route, or wait for the reset.
- Tell the user which route is suspended and until when.
- Do not retry the same route before the reset.

## `projects/troubleshooting/brief-attempts`

Name: Brief attempts
Applicability: tools `brief_context`, `delegate`; errorCodes `projects/brief-attempt-conflict`, `projects/brief-closed`, `projects/execution-brief-run-mismatch`

Summary: A Brief can have many attempts, but each worker works on one Brief.

Rules:

- brief-attempt-conflict: finish the current Brief first, or start a separate worker for the other one.
- brief-closed: create a new Brief if the assignment changed; otherwise ask the orchestrator to reopen it.
- execution-brief-run-mismatch: omit runId; the Brief decides the Run.

## `projects/troubleshooting/process-ownership`

Name: Stopping workers
Applicability: tools `delegation_cancel`; errorCodes `projects/not-process-owner`, `projects/runtime-status-terminal`

Summary: 876 stops only workers it started, and a worker that ended stays ended.

Rules:

- not-process-owner: stop the worker where it runs (its terminal, T3 Code or its harness), then check delegation_status.
- runtime-status-terminal: the worker already ended; read its report and re-delegate the same Brief if work remains.
