# D17: Resource and usage readings never refuse a launch

State: agreed (owner, 2026-12-20). Supersedes D12's crash-floor hard stop.

No reading refuses, holds or queues a delegation, under any name (routing, scheduling, recommendation, admission, refresh): not quota estimates, earlier provider failures, stale or live memory and CPU readings, worker counts, collector or refresh failures, or recommendations. They return warnings with their age.

What can refuse: an invalid configuration (the harness cannot run the model), missing authorization, invalid credentials, a duplicate active attempt (reconciled to the existing worker, not refused), and Rex itself failing to start the process. A provider's real refusal after launch is recorded as the failure, and the orchestrator decides what next.

D12's crash floor becomes a warning. The machine is protected by OS-enforced limits on each worker (D06: its own systemd scope with `MemoryMax` and `OOMPolicy=continue`), so an out-of-memory worker dies alone instead of a launch being refused. Keep those limits; do not add any pre-launch gate in their place.

Why: the launcher failed by treating readings as permission. A real provider or kernel outcome is more authoritative than any estimate. Enforced by types and regression tests in PROJ-1027.
