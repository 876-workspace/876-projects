# An unavailable module explains why

Status: accepted (proposed by the orchestrator; owner approved planning 2026-12-15)

## Decision

`ProjectModuleState` gains `tier`, `dependsOn`, `requiresCapabilities` and `reason`, where `reason` is `null` when effective, otherwise the first that applies in this order: `not-entitled`, `dependency-off`, `capability-missing`, `disabled`.

Surfaces use it as follows:

| Reason | Navigation and tabs | Direct URL to a page | Settings → Modules row |
| --- | --- | --- | --- |
| `not-entitled` | hidden | "Not in your plan" callout | "Not in plan", no toggle |
| `dependency-off` | hidden | "Turn on <parent> first" callout | toggle disabled, text names the module to turn on |
| `capability-missing` | hidden | "This install has no <capability> provider" callout | no toggle, text names the setting |
| `disabled` | hidden | "<Module> is turned off" callout with a Settings link for people with `settings.edit` | toggle |

## Consequences

One shared component, `ModuleUnavailable` (`src/components/patterns/module-unavailable.tsx`), renders the callout, replacing `CustomersModuleDisabled` and the Delivery Library equivalent.
