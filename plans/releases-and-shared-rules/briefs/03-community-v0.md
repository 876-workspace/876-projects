# Phase 03: Community v0 contracts (index)

Goal: every v0 finding in Community except the HTTP prefix is gone. Decisions: D01 (everything is v0), D03 (client
compatibility by version).

| Brief                                     | What                                                                            | Worker         | Order     |
| ----------------------------------------- | ------------------------------------------------------------------------------- | -------------- | --------- |
| [03a](03a-v0-names-and-client-version.md) | Client version check, `V1` names, `-v2` docs, release placeholder, rule rewrite | Argon high     | first     |
| [03b](03b-one-tracking-policy.md)         | One tracking policy and one grant scope; `development_policy_adopt_v2` deleted  | Codex Sol high | after 03a |

Branch: `feature/releases-and-shared-rules` in `/root/projects/876-projects-release-plan`.

Done when: `grep -rnE "V1\b|V2\b|_v2\b|-v2\b|adopt_v2|policyVersion|scopeVersion|CLIENT_CONTRACT" apps sdk mcp cli src`
(excluding `node_modules`, `prisma/migrations`, and OTLP `scopeVersion` in `runtime.otlp*` and `sdk/src/runtime/*`,
which is the OpenTelemetry instrumentation-scope field) returns nothing, and the scoped tests pass.
