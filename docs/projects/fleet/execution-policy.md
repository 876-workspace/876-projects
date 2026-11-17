# Execution policy

Execution rules let a project restrict which providers, account data-treatment commitments, harness families, and independent reviewers may handle work matching specific repository paths, Brief sensitivity levels, Issue labels, or work-item types. Rules are stored on the project's development policy (`executionRules`) and enforced in `apps/api` before delegation, before a machine launches a worker, and before work is accepted.

## 1. Configure `executionRules` on a project

Updating `executionRules` replaces the full ordered list (maximum `100` rules). Rules are evaluated in order and **every matching rule applies**, so the strictest requirement wins and a later rule cannot relax an earlier one. Pass `[]` to clear all rules.

Each rule has three top-level properties:

- **`match`** (all supplied fields combine with `AND`; omitting `match` or any field inside it matches everything):
  - `paths`: up to `100` glob patterns (`*`, `**`, `?`; a plain path covers everything beneath it). Checked for glob overlap against `Brief.scopePaths` before execution, and directly against changed paths (`changedPaths`) at acceptance.
  - `dataLevels`: one or more of `public`, `internal`, `confidential`, `restricted`. A Brief with no `dataLevel` never matches a `dataLevels` rule.
  - `labels`: up to `50` Issue label names (matched case-insensitively).
  - `issueTypes`: up to `50` work-item type keys such as `bug` or `task` (matched case-insensitively).
- **`require`**:
  - `providers`: `{ allow?: string[], deny?: string[] }` (up to `100` provider keys each). Checks every provider in the route (`modelDeveloperOrgKey`, `modelProviderKey`, `gatewayProviderKey`, and `Account.providerKey`). When `allow` is set, an unknown provider is also refused.
  - `dataTreatment`: `{ noTrainingOnInputs?: boolean, zeroRetention?: boolean }`. Unknown values fail closed.
  - `harnessFamilies`: up to `50` harness keys (e.g. `claude`, `codex`), matched case-insensitively.
  - `reviewer`: `{ modelFamilies: string[], independent: true }`. Trailing `*` wildcards match model family prefixes (e.g. `claude-opus*`).
- **`reason`**: required non-empty explanation (`1`–`500` characters) shown on refusals and written to policy decision events.

### Example: MCP `eight76 policy set`

```json
{
  "project": "PRJ",
  "executionRules": [
    {
      "match": {
        "paths": ["apps/api/src/billing/**"],
        "dataLevels": ["confidential", "restricted"]
      },
      "require": {
        "providers": {
          "allow": ["anthropic", "openai"],
          "deny": ["deepseek"]
        },
        "dataTreatment": {
          "noTrainingOnInputs": true,
          "zeroRetention": true
        },
        "harnessFamilies": ["claude", "codex"],
        "reviewer": {
          "modelFamilies": ["claude-opus*"],
          "independent": true
        }
      },
      "reason": "Billing code and confidential work require approved providers, zero retention, and independent Opus review."
    }
  ]
}
```

### Example: SDK (`@876/projects`) or REST API

```ts
import {
  createProjectsClient,
  createProjectsServiceCredential,
} from '@876/projects'

const client = createProjectsClient({
  baseUrl: process.env.PROJECTS_BASE_URL!,
  credential: createProjectsServiceCredential({
    baseUrl: process.env.PROJECTS_BASE_URL!,
    secretKey: process.env.PROJECTS_SERVICE_SECRET_KEY!,
  }),
})

await client.delivery.policy.update('org_123', 'proj_123', {
  executionRules: [
    {
      match: { labels: ['security'], issueTypes: ['bug'] },
      require: {
        dataTreatment: { noTrainingOnInputs: true },
        reviewer: { modelFamilies: ['gpt-5*'], independent: true },
      },
      reason: 'Security bug fixes require no-training accounts and independent review.',
    },
  ],
})
```

REST endpoint: `PATCH /v1/organizations/:organizationId/delivery/projects/:projectId/development-policy` with body `{ "executionRules": [...] }` and service token header `x-876-service-token`.

## 2. Mark Brief sensitivity with `dataLevel`

Briefs carry an optional `dataLevel`: `public`, `internal`, `confidential`, or `restricted` (ordered lowest to highest sensitivity in `DATA_LEVELS`).

- Pass `dataLevel` when creating or updating a Brief (`projects_write resource brief action create`, `projects_write resource brief action update`) or inline via `delegate.start`.
- Once an Execution has started on a Brief, `dataLevel` becomes immutable alongside `scopePaths` and `bodyMarkdown`: attempting to change it returns `projects/brief-immutable`.

## 3. Set Account `trainsOnInputs` and `zeroRetention` flags

Daemon account synchronization upserts accounts and machine instances, **never** `trainsOnInputs` or `zeroRetention`. Only the Account owner (or operator when an Account has no `ownerUserId`) sets those flags explicitly:

```ts
const { data, error } = await client.delivery.accounts.update(
  'org_123',
  accountRef,
  {
    actorUserId: 'user_owner_1',
    trainsOnInputs: false,
    zeroRetention: true,
  }
)
```

REST equivalent:

```bash
curl -sS -X PATCH \
  "$PROJECTS_BASE_URL/v1/organizations/$ORG_ID/delivery/accounts/$ACCOUNT_REF" \
  -H "Content-Type: application/json" \
  -H "x-876-service-token: $PROJECTS_SERVICE_TOKEN" \
  -d '{
    "actorUserId": "user_owner_1",
    "trainsOnInputs": false,
    "zeroRetention": true
  }'
```

Key rules:

- **Ownership check**: if the Account has an `ownerUserId`, `actorUserId` must match it or the API returns `projects/forbidden`.
- **Fail-closed unknowns**: setting a flag to `null` clears it to unknown. When a rule requires `noTrainingOnInputs: true` or `zeroRetention: true`, an unset (`null`) value fails as `training-unknown` or `zero-retention-unknown`.
- **Plan catalog interaction**: `AiPlan` records store `trainsOnInputsByDefault` and `zeroRetentionAvailable`, and `resolveAccountTreatment` supports a `PlanDataTreatmentSource` fallback for `trainsOnInputs`. Because `delivery.execution-policy-service.ts` currently wires `noPlanDataTreatment` by default, set `trainsOnInputs` and `zeroRetention` directly on each Account that handles restricted or regulated work.

## 4. How rules are enforced in order

1. **Delegation (`delegate.start`)**: if the caller names `target.model`, `checkDelegation` evaluates providers and harness against the Brief's `scopePaths`, `dataLevel`, Issue `labels`, and Issue `type`. A violation immediately fails with `projects/execution-policy-refused` (HTTP `403`) before creating a Brief, Execution, or runtime binding. If `target.model` is omitted, evaluation defers to machine preflight.
2. **Machine preflight (`runPreflight`)**: before checking quotas (`runUsageStep`), the daemon runs workspace checks and then `runEligibilityStep`, calling `POST /v1/organizations/:organizationId/delivery/executions/:executionId/policy-eligibility` with all candidate launch profiles and their resolved `accountRef`s.
   - Disallowed candidates are dropped **before** usage/quota is consulted, so policy refusals never misreport quota errors.
   - If no candidate passes, or if the policy-eligibility call fails, the launch fails with `policy-refused` (`projects/execution-policy-refused`) and the Execution is marked `startup_failed`, naming the 1-based rule index, violation detail, and `reason`.
3. **Acceptance (`POST .../delivery/executions/:executionId/accept`)**: `checkAcceptance` re-evaluates the worker's recorded providers, `harnessKey`, and bound `ExecutionRuntimeBinding.accountRef` against the concrete files changed (`changedPaths`).
   - Violations or missing independent reviewer sign-off return `projects/execution-policy-acceptance-blocked` (HTTP `403`).
   - When any matching rule includes `reviewer`, acceptance requires `acceptedByExecutionId` pointing to a **different** Execution that was **not** spawned by the worker (`reviewer.parentExecutionId !== worker.id`) and whose `modelFamily` matches every matching rule's `modelFamilies`.
   - If a violation occurs and no matching rule defines a `reviewer`, acceptance is blocked outright; re-run the work on an eligible route or update the project's rules.

## 5. Auditing decisions and troubleshooting

- **Fail-closed rule parsing**: if stored `executionRules` fail schema validation, all delegation, eligibility, and acceptance checks refuse until rewritten with valid rules.
- **Audit trail**: checks with matching rules in `policy-eligibility` and `accept` emit `execution-policy.allowed` or `execution-policy.refused` delivery events on the Run/Execution (pre-Brief `delegate.start` emits `execution-policy.refused` on failure). Event `metadata` records `phase`, `candidate`, `matchedRules`, `violations`, `requiredReviewers`, `providers`, `harness`, and `treatment`.
- **Violation codes (`EXECUTION_POLICY_REQUIREMENTS`)**: `provider-denied`, `provider-not-allowed`, `harness-family`, `training-on-inputs`, `training-unknown`, `zero-retention`, `zero-retention-unknown`.
- **Unmanaged executions**: sessions started outside the daemon have no bound `accountRef`, so `dataTreatment` rules see both flags as `null` (unknown) and refuse.
