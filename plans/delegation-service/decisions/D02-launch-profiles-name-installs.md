# Launch profiles name installs; model and effort come from the request

## Context

A launch profile today bundles an install (account and environment, such as `HOME=/root/agy2-home`) with a
model and an effort. `resolveLaunchProfile` in `cli/src/daemon/profiles.ts` matches a `--harness` and
`--model` request to the first profile with that harness and model, then launches with that profile's
effort: the requested effort is ignored. A model and effort pair that no profile lists launches on an
ad-hoc profile with no environment, so it runs on the default install whatever its quota. The owner does
not want to add a profile per model and effort.

## Decision

For a request that names a harness, every local profile of that harness is a candidate install, whatever
its model. The requested model and effort replace the profile's own. Candidates are ranked by the existing
usage step, so the install with quota wins. `--account <name>` picks one install. A request with no
model uses the chosen profile's model; with no effort, the profile's effort.

## Rationale

The orchestrator names what it wants (harness, model, effort); the service picks where it runs.

## Alternatives considered

- Profile per model and effort, as now: the owner rejected it.
- A separate install registry: right long-term (PROJ-288) but not needed for this change.

## Consequences

A profile's model and effort become defaults. Policy checks (`routeAllowed`) run on the requested model.
