# Agent-facing text for the agent delegation run

Every piece of text that an agent reads and that this run adds or changes is written here, by the orchestrator. Workers install it **verbatim**; they never write their own agent-facing text. If a worker needs text that is missing here, it uses the placeholder `TODO(guidance): <purpose>` and lists it in its report; the orchestrator writes it here and installs it during review.

`{name}` marks a value the code interpolates. Everything else is literal.

## How guidance works today (verified on `main`, 2026-11-08)

| Piece                                                                             | Where it lives                                                                                              | Can change without a release?                                                                                                                                                                                                           |
| --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Server guidance artifacts (defaults, guides, cards, troubleshooting, preferences) | Projects API (`GuidanceArtifact`/`GuidanceRevision`), versioned per scope, canary/stable/rollback (PR #100) | **Yes.** Publish a new revision (Console "Server Guidance" tab in Cloud, monorepo #943; API in Community). Running MCPs re-check the version at most every 60 s and add `Guidance updated: <slugs>` to the next tool result (PR #107).  |
| Seeds for those artifacts                                                         | `sdk/src/guidance/seed.ts` and `sdk/src/guidance/agent-instructions.ts` (TypeScript strings)                | Applied by `pnpm guidance:seed` during API deploy (`build:api:deployment`). A changed seed becomes a **draft** revision; `projects/cards/*` publish automatically; a revision edited in Console is never overwritten (`console-drift`). |
| MCP startup instructions (charter + profile defaults)                             | Bundled code: `instructionsForProfile()` = `MCP_CHARTER` + `*_INSTRUCTIONS`                                 | **No.** The text an agent sees at session start needs an MCP release. Published defaults reach agents only through `guidance_resolve`/`guidance_get` and update notices. (Known gap; not changed in this run.)                          |
| Tool and parameter descriptions                                                   | `mcp/src/*.ts` registrations                                                                                | No (MCP release).                                                                                                                                                                                                                       |
| Hook context lines, worker prompt, notices, recovery reports, error messages      | CLI, daemon, MCP and API code                                                                               | No (release of the component).                                                                                                                                                                                                          |

A central code folder of default texts (for example Markdown files loaded by both the seed and the MCP bundle) is **not** implemented and is not part of this run. This folder is the single source for this run's text.

## Files and where each text is installed

| File                               | Installs into                                                                                                 | Live-editable later         | Phase                                          |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------- | --------------------------- | ---------------------------------------------- |
| `charter.md`                       | `MCP_CHARTER` (`sdk/src/guidance/agent-instructions.ts`) and seed `projects-core`                             | seed: yes; startup copy: no | 07                                             |
| `defaults/agent.md`                | `AGENT_INSTRUCTIONS` and seed `projects/agent-defaults`                                                       | seed: yes; startup copy: no | 07                                             |
| `defaults/worker.md`               | `WORKER_INSTRUCTIONS` and seed `projects/worker-defaults`                                                     | seed: yes; startup copy: no | 07                                             |
| `defaults/orchestrator.md`         | `ORCHESTRATOR_INSTRUCTIONS` and seed `projects/orchestrator-defaults`                                         | seed: yes; startup copy: no | 07                                             |
| `guides/workflows.md`              | seed `projects/workflows` (`seed.ts` `guides`)                                                                | yes                         | 07                                             |
| `guides/delegation.md`             | **new** seed `projects/delegation` (kind `guide`)                                                             | yes                         | 07                                             |
| `guides/agent-workflow-reports.md` | `PROGRESSIVE_DOCS_GUIDANCE` "Agent workflow reports" section (`mcp/src/vocabulary-instructions.ts`)           | no                          | 07                                             |
| `cards.md`                         | seed cards `projects/cards/*`                                                                                 | yes (auto-published)        | 07                                             |
| `troubleshooting.md`               | **new** seed array of `troubleshooting` artifacts                                                             | yes                         | 07                                             |
| `tools.md`                         | MCP tool and parameter descriptions                                                                           | no                          | 03, 05, 08, 09 (each phase installs its tools) |
| `runtime-text.md`                  | hook context lines, worker prompt preamble, notices, Stop text, recovery reports, `delegate` fallback summary | no                          | 03, 04, 05, 06                                 |
| `errors.md`                        | agent-visible messages for new error codes                                                                    | no                          | 02, 03, 05, 08, 09, 10                         |
| `vocabulary.md`                    | `sdk/src/vocabulary.ts` term definition (then regenerate `terminology.md`)                                    | no                          | 07                                             |

## Rules for installing

1. Copy text exactly. Keep sentence boundaries and line breaks.
2. Defaults and the charter are written for the feature filter (`filterFeatureInstructions`, `sdk/src/guidance/delivery.ts`): when an organization disables a feature, every sentence mentioning it is dropped (live sessions: `session`, `session_start`, `session_update`, `session_end`, `sessions_list`, `presence`; goals: `goal`; cycles: `cycle`; time tracking; captures; transcript capture: `transcript`, `trace`, `session log`). Each rule therefore stands in its own sentence. Do not merge sentences when installing.
3. Do not use numbered lists in defaults or the charter (the filter splits on `. ` and would break them).
4. Cards are at most 120 words (summary + rules); `cards.md` texts are already within the limit.
5. The bundled `*_INSTRUCTIONS` constants and the seeded `projects/*-defaults` bodies must be identical (the seed imports the constants; keep it that way).
6. Error codes are the MCP/API `code` values (`projects/<kebab>`); troubleshooting artifacts match them through `applicability.errorCodes`.

## Release steps after the run (for the user)

- Deploying the API runs `pnpm guidance:seed`: the four defaults, `projects-core`, `projects/workflows`, `projects/delegation` and the troubleshooting artifacts arrive as **drafts**; cards publish automatically.
- In Console → Server Guidance (Cloud) or through the guidance API (Community): review each draft, publish to canary, then promote to stable. Running agents pick up the new stable text within about a minute.
- The MCP package must also be released (rebuilt and reinstalled) so new sessions start with the new bundled charter and defaults.
