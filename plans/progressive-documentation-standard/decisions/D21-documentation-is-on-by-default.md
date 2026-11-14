---
id: D21
status: accepted
date: 2026-11-13
---

# D21: Documentation is an optional module that is on by default in both editions

## Context

The owner: modules "would be optional", with documentation "enabled by default and provisioned to be enabled by default in Cloud".

`PROJECTS_MODULE_CATALOG` (`sdk/src/settings-catalog.ts`) makes every module except `projects` and `issues` optional and sets `enabledByDefault: true` for all of them, so `documentation` is already optional and on by default in Community. A module is effective only when it is also entitled (`resolveProjectsModules`; `ProjectModuleState.effective` is "entitled AND organization-enabled"). In Cloud, entitlement comes from the organization's plan, which is owned by the monorepo.

## Decision

- `documentation` stays optional and enabled by default. No change in Community.
- In Cloud, `documentation` is entitled on every plan, so a new organization has it on without anyone switching it. This is a monorepo change, filed as an Issue in `CLOUD` and done in the adoption phase.
- Depth (D06) and gate (D08) apply only while the module is effective. When it is off: no docs requirements, no gate, the documentation sections of the templates are `disabled` (D19), the "What is known" block and the `docs` checklist line are omitted (D20), and the process guide's documentation duties are skipped (D18).
- Turning the module off never deletes pages or entities.

## To confirm before the brief

Where Projects Cloud declares which modules a plan entitles (`packages/projects-hosted` in the monorepo), read after the monorepo plan is complete.

## Why

Documentation that has to be switched on is documentation most organizations never see. Optional keeps the choice with them.

## Rejected

- Making documentation a required module: organizations that track work for non-software projects have no code to document.
- A Cloud-only default: the catalog default already applies to both editions.
