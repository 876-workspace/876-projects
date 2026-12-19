# Write the Rex runtime setup and troubleshooting pages

Issue: PROJ-998
Repository: none. Publish with the `docs.write` workflow to project PROJ into documentation publications. Runs last, after Phase 10.
Read the merged code first, Decisions D01 to D14, and the Phase 1 and Phase 6 reports.

## Objective

A self-hoster or one of our orchestrators can run work on Rex, T3 or a plain shell without reading code.

## Pages

1. How work runs: Projects gives a recipe; Rex, T3 or a shell runs it; the forwarder reports; checks advise and never hold; a Rex exit never completes work.
2. Set up Rex on a machine: install from Superlogical (link only; never bundled), `rex server install` (and the `XDG_RUNTIME_DIR` note), `rex skill`, supported versions, `eight76 doctor`.
3. Helper commands: `eight76 models`, `usage`, `fleet`, `recipe`, `delegate`, `wait`, with real output.
4. Orchestrators in Rex: starting an orchestrator session in a Rex block and how it shows in Live View.
5. Troubleshooting: Rex not detected, unsupported version, forwarder unhealthy, worker shown unreachable, quota found by trying, stale readings.

Style: Stripe-style, plain sentences, real output from the reports without secrets or IPs.

## Report

Page titles and links.
