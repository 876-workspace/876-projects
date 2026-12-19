# Write the Rex runtime setup and troubleshooting pages

Issue: PROJ-998
Repository: none. Publish with the `docs.write` workflow to project PROJ, using documentation publications once PR #429 and #438 are merged.
Read the merged code first: `cli/src/daemon/runtimes/rex*.ts`, the launch profile schema, `eight76 doctor` output, Decisions D01 to D11, and the Phase 1 and Phase 6 reports.

## Objective

A self-hoster or one of our orchestrators can turn Rex on, check it, and fix the common failures without reading code.

## Pages

1. Rex runtime overview: what Rex does for Projects and what stays with the daemon; optional and off by default; the trust rule (a Rex exit never completes work).
2. Set up Rex on a machine: install from Superlogical (link only; Projects never bundles Rex), `rex server install`, supported versions, `eight76 doctor` output.
3. Launch workers in Rex: launch profile `runtime: 'rex'`, how slots and memory caps apply, how cancel works.
4. Troubleshooting: Rex not detected, unsupported version, Rex unreachable during a run, worker shown unreachable, launch refused because Rex is down, secrets and why `--env` is not used.

Style: Stripe-style, plain sentences, examples with real command output from the reports (no secrets, no machine IPs).

## Report

Page titles and links.
