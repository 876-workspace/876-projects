# Fleet documentation

Operational guides for running the 876 agent daemon across machines, pooling accounts and quota windows, guarding host capacity, observing live harnesses, and enforcing project execution policies.

## Machines, daemon setup, and external runtimes

- [Installing the daemon on another machine](./daemon-install.md) — Prerequisites, prebuilt CLI/MCP wrappers (`eight76` and `876-projects-mcp`), `eight76 connect` / `eight76 login`, `~/.876/machine.json`, OS fingerprint enrollment rules, `systemd --user` / `launchd` service setup, and `eight76 doctor`.
- [Machines and the fleet view](./machines-and-fleet-view.md) — Heartbeat and telemetry sampling, `/fleet` and `/agents` views, `eight76 fleet` MCP output, `eight76 fleet drain|stop|cleanup`, and remote heavy verification (`eight76 heavy --on <machine>`).
- [T3 setup with several accounts](./t3-multi-account-setup.md) — Pairing T3 Code environments (`eight76 t3 connect`), mapping provider instances in `~/.876/accounts.json`, configuring per-account T3 Launch Profiles (`--runtime t3`), and T3 lifecycle caveats.

## Accounts, quota, and route preflight

- [Accounts and quota windows](./accounts-and-quota-windows.md) — Salted logical account identity (`accountRef`) across machines, host-local instances, quota window collection, and route suspensions.
- [Usage preflight and buckets](./usage-preflight-and-buckets.md) — Bucket-level quota pooling, preflight eligibility/ledger/reader/probe steps, and automatic fallback between sibling accounts and profiles.

## Capacity, guards, and cleanup

- [The heavy-work queue and operation locks](./heavy-queue-and-locks.md) — Daemon heavy-work queue (`HeavyQueue`) memory/pressure admission, verification deduplication, and server-backed `OperationLock` leases with fencing tokens.
- [The repo shim and machine guard](./repo-shim-and-machine-guard.md) — Transparent queue admission through the repository script shim (`scripts/heavy.mjs`) and machine-level guards.
- [Cleanup and safe-stop rules](./cleanup-and-safe-stop.md) — Conservative process protection (`PROTECTED_PROCESS_RULES`), stop-candidate detection, automated/manual cleanup passes, and `eight76 fleet stop` / `cleanup`.

## Live telemetry, policy, and plans

- [Live capture and harnesses](./live-capture-and-harnesses.md) — Live session telemetry, `liveCapture` tap levels, Tier 0 privacy filtering, provenance/authority boundaries, and `/agents` display.
- [Execution policy](./execution-policy.md) — Project execution rules (`executionRules`) governing allowed providers, data treatments, harness families, model routes, and reviewer requirements.
- [Plans and subscriptions](./plans-and-subscriptions.md) — Tenant AI plan catalog (`AiPlan`) tiers, account subscriptions, billing cycles, and capacity/model associations.
