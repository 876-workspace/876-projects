# D13 — Launch profiles, routing policy and route health

Status: accepted (2026-11-08).

## Context

Model ids were guessed (three invalid Flash ids); quota was discovered only at launch (agy Sonnet, 160 h reset; agy Argon later); the routing order (agy Sonnet → agy Argon → claude2 → Flash for easy work) lived only in orchestrator memory; accounts matter (the user runs `claude` and `claude2` with different `CLAUDE_CONFIG_DIR`).

## Decision

- **Launch profiles** are host-local (`~/.876/profiles.json`, `eight76 profiles list|add|remove|check`): name → `{ harness, account?, model, effort?, env?, args?, minMemoryMb?, authCheck?, maxRuntimeMs? }`. Command templates come from `HARNESS_LAUNCH_PROFILES` and `cli/src/harnesses/*`.
- **Routing policy** stays server-side in `Tenant.agentRoutingPolicy`, extended with `profilesByRole: Record<role, string[]>`.
- **Route health** (`AgentRouteHealth` table): scope `{ harnessKey, account?, model? }`, `status suspended|healthy`, `reason quota|auth|invalid-model|startup`, `resetAt`, `detail`, `observedAt`, `observedByExecutionId?`. Recorded by the daemon from classified exits; read by preflight and by `delegate` route choice; broadcast as `route.suspended/restored` notices.
- Reset parsing: "Resets in 160h28m", "try again in …", "retry after N seconds", "resets at <time>"; unknown → now + 60 min. After `resetAt` the route is eligible; the next real launch confirms. No paid probes.
- Model validation: harness model listing where a free command exists (cached 24 h) plus the AI catalog; invalid → error listing valid ids.
- Explicit target that is suspended → `route-suspended` error with `resetAt` and the next healthy profile (no silent switch). No target → first healthy profile for the role; at most one automatic fallback attempt after a route failure.
