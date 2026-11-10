# Edition feature map

Which features are **shared** (both editions), **Community-only** or **Cloud-only**, and how each is gated. Read this before you place a feature in an edition, gate one, or answer a question about what an edition offers. Do not infer edition placement from memory or from where code happens to live.

- **Projects Community** (code identifier `community`): this repository, public and self-hosted.
- **Projects Cloud** (code identifier `hosted`): 876's hosted distribution, built in the 876 monorepo from a pinned Community commit plus `packages/projects-hosted` (ADR [035](035-projects-editions.md)).

## Rules

1. Shared code lives here, in Community. Cloud never forks or copies it.
2. A Cloud-only feature is gated in one of three ways, and nowhere else:
   - **module**: a Cloud module key, enabled only through the hosted extension entry;
   - **capability**: a `RuntimeCapabilities` field (`sdk/src/delivery-capabilities.ts`) that Community's `runtimeFeaturesLocal` reports as `false` and Cloud's providers entry reports as `true`;
   - **provider**: a provider selector value (`*_PROVIDER=876`) that only the hosted entry implements.
3. A Community-only feature is something Cloud replaces with its own provider or does not ship (for example local sign-in).
4. Adding, moving or removing an edition-relevant feature updates this table **and** `EDITION_FEATURES` in `sdk/src/product/editions.ts` in the same change. A test keeps the two equal (Phase 14 of `plans/preferences-and-planning-records`).
5. UI visibility is not the gate. The API enforces the gate (capability check, module check or provider).

## Features

| Key                      | Availability   | Gate                                         | Owner                                                                                            | Summary                                                                               |
| ------------------------ | -------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| `work-tracking`          | shared         | none                                         | `apps/api/src/modules/issues`                                                                    | Projects, Issues, Teams, Goals, Cycles, Calendar, Initiatives, Triage, Custom Data.   |
| `delivery`               | shared         | module `delivery`                            | `apps/api/src/modules/delivery`                                                                  | Plans, Runs, Briefs, Executions, Reports, Decisions, delegation and the agent daemon. |
| `guidance`               | shared         | none                                         | `apps/api/src/modules/guidance`                                                                  | Versioned server guidance with scopes, locks, canary and stable.                      |
| `harness-guidance`       | shared         | none                                         | `apps/api/src/modules/guidance`                                                                  | Guidance targeted at a harness (`harness-guide`), including the Codex goal block.     |
| `preferences`            | shared         | none                                         | `apps/api/src/modules/preferences`                                                               | Typed organization, team, project and personal settings.                              |
| `documentation`          | shared         | module `documentation`                       | `apps/api/src/modules/docs`                                                                      | Progressive Docs.                                                                     |
| `reports`                | shared         | module `reports`                             | `apps/api/src/modules/reports`                                                                   | Non-financial reports.                                                                |
| `automation`             | shared         | module `automation`                          | `apps/api/src/modules/automation`                                                                | Workflow automation and notifications.                                                |
| `integrations`           | shared         | module `integrations`                        | `apps/api/src/modules/integration`                                                               | GitHub and other integrations.                                                        |
| `local-resume`           | shared         | none                                         | `cli/src/daemon/resume.ts`                                                                       | `eight76 resume` from runtime-binding metadata on the same machine.                   |
| `model-guidance`         | cloud-only     | capability `modelGuidance`                   | `apps/api/src/modules/guidance`                                                                  | Guidance targeted at a model or model family (`model-guide`), managed in Console.     |
| `transcript-upload`      | cloud-only     | capability `transcriptUpload`                | `apps/api/src/modules/agent-capture`                                                             | Uploading agent session transcripts.                                                  |
| `remote-continue`        | cloud-only     | capability `remoteContinue`                  | `cli/src/daemon/command-channel.ts`                                                              | Continuing a session from the web through the daemon command channel.                 |
| `cloud-runners`          | cloud-only     | capability `cloudRunners`                    | 876 monorepo                                                                                     | Agents running on 876 infrastructure.                                                 |
| `time-tracking`          | cloud-only     | module `time-tracking`                       | 876 monorepo (`packages/projects-time`); Community code still present until editions Phase 12    | Time entries and timesheets.                                                          |
| `project-finance`        | cloud-only     | module `project-finance`                     | 876 monorepo (`packages/projects-finance`); Community code still present until editions Phase 12 | Budgets, rates, project billing, budget variance.                                     |
| `client-portal`          | cloud-only     | module `client-portal`                       | 876 monorepo (`packages/projects-portal`); Community code still present until editions Phase 12  | Client grants and the `/portal` surface.                                              |
| `console-administration` | cloud-only     | provider `identity=876`                      | 876 monorepo (`apps/console`)                                                                    | Console app administration, including Server Guidance.                                |
| `labs`                   | cloud-only     | none (hosted `guidanceSources` entry)        | 876 monorepo                                                                                     | Opt-in announcements through the guidance sources slot.                               |
| `local-identity`         | community-only | provider `identity=local`                    | `apps/api/src/providers/identity/local.ts`                                                       | Built-in users and sign-in for self-hosting.                                          |
| `oidc-sign-in`           | community-only | provider `identity=local` with OIDC settings | `apps/api/src/providers/identity/oidc.ts`                                                        | Sign-in through an external OpenID Connect provider.                                  |
| `disk-storage`           | community-only | provider `storage=local`                     | `apps/api/src/providers/storage`                                                                 | File storage on the server's disk.                                                    |
| `self-host-packaging`    | community-only | none                                         | `deploy/`, PR #108                                                                               | Docker images and Compose stack.                                                      |

## When you are unsure

If a feature is not in the table, it has no edition decision yet. Ask the user before gating it, then add it here.
