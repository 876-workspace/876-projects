# D17: Estimates never refuse a launch

State: agreed (owner, 2026-12-20). Extends D12.

Quota estimates, earlier provider failures, stale memory or fleet readings and recommendations can only warn. They cannot refuse, hold or queue a delegation, under any name (routing, scheduling, recommendation, admission). What can refuse: an invalid configuration (model the harness cannot run), missing authorization or credentials, a duplicate active attempt (reconciled to the existing worker), Rex itself failing, and D12's live crash-floor check, which `--force` overrides. A provider's real refusal is recorded as the failure.

Why: the launcher failed by treating last readings as current truth. A real provider error is more authoritative than any estimate. Regression tests guard this (Issue "Regression tests for advisory-only launch checks").
