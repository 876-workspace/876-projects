---
title: Shared 876 widgets
summary: How host-mounted widgets separate UI distribution from data ownership, enforce layered feature flags, and compose into each application's dock.
layer: guides
kind: concept
sources:
  - packages/widgets/src/catalog.ts
  - packages/widgets/src/react/index.ts
  - apps/widgets-api/src/app/api/v1/notes/route.ts
  - apps/widgets-api/src/app/api/v1/collections/route.ts
replaces:
  - /root/projects/876/docs/widgets.md
---

# Shared 876 widgets

Widgets are host-mounted user tools such as Notepad, 876 Calendar, and 876 Chat that appear inside an application's dock or secondary rail without turning any host app into the owner of another domain's database.

## Definition

Every widget defines three independent axes in the shared catalog:

- **Distribution (`shared` or `host`):** Where the widget may appear. Shared widgets can be mounted by multiple applications; host-exclusive widgets exist in one application only (for example Console Live Logs).
- **Data ownership (`widgets` or `external`):** Which bounded context stores authoritative content. Widget-native tools store records in the Widgets service database; external-data widgets read and write through their source domain (for example 876 Work or Core audit logs).
- **Surface (`panel` or `secondary-rail`):** Where the host renders the widget after availability and permission checks pass. Panel widgets mount in the floating dock; secondary-rail widgets such as 876 Chat evaluate the same layered feature flags separately from panel dock resolution.

| Widget | Distribution | Data owner | Surface | Ownership scope |
| --- | --- | --- | --- | --- |
| Notepad (`notepad`) | `shared` | `widgets` | `panel` | Account |
| 876 Calendar (`work`) | `shared` | `external` (876 Work) | `panel` | Organization |
| 876 Chat (`chat`) | `shared` | `external` | `secondary-rail` | Account |
| Console Live Logs | `host` | `external` (Core audit) | `panel` | Host (Console) |

## Invariants

- **Widgets Postgres stores widget-native data only:** Hosts never receive the Widgets database URL, and external-domain records (such as Billing, Work, or Core audit data) are never duplicated into Widgets tables.
- **No built-in dock list:** The shared dock mounts only the explicit widget entries passed by the host client component.
- **Layered hyphenated feature gates:** A shared widget is active in a host only when both platform-level flags (`platform-widgets` and `platform-widgets-<id>`) and host-level flags (`<host>-widgets` and `<host>-widgets-<id>`) are enabled. A host-exclusive widget requires only its host-level parent and widget flags.
- **Permissions filter after feature flags:** Even when feature flags enable a widget, the host checks any per-host permissions declared in the catalog (for example `my-work.view` for 876 Calendar in 876 Invoice) before rendering the entry.
- **No pre-launch metadata version field:** Widget catalog definitions carry no `version` field before launch.

## Relationships

| Concern | Owner | Role |
| --- | --- | --- |
| Shared dock, catalog, and widget-native tools | Widgets platform | Resolves enabled widget IDs, renders the floating dock/popout shell, and owns Notepad notes and collections. |
| External-domain widgets | Owning domain package | Builds on the Widgets dock contract while keeping data and API calls inside its own domain (such as 876 Calendar backed by 876 Work). |
| Host applications | Console, Invoice, and other hosts | Expose same-origin API proxies, apply session and feature gates, and pass dock entries to the shared dock component. |
| Console administration | Console Widgets pages | Manage PostHog-backed feature flags and inspect or moderate widget-native Notepad records with audit logging. |

## Examples

### Availability flag matrix

Only hyphenated feature slugs enable widgets; underscore-delimited feature keys have no effect:

| Widget | Platform flags | Host flags (examples) |
| --- | --- | --- |
| Notepad | `platform-widgets`, `platform-widgets-notepad` | `console-widgets`, `console-widgets-notepad`; `billing-widgets`, `billing-widgets-notepad` |
| 876 Calendar | `platform-widgets`, `platform-widgets-work` | `invoice-widgets`, `invoice-widgets-work` |
| 876 Chat | `platform-widgets`, `platform-widgets-chat` | `console-widgets`, `console-widgets-chat`; `billing-widgets`, `billing-widgets-chat` |

### Adding another widget

1. Choose `distribution`, `dataOwner`, and `surface` independently.
2. If the widget owns native data, define its Zod schemas and inferred TypeScript types once in the Widgets package and add a dedicated table family plus versioned API routes in the Widgets service.
3. If another domain owns the data, place the widget panel and dock entry factory in that domain's package rather than adding a cross-domain dependency to Widgets.
4. Register catalog metadata and hyphenated feature flags, mount the dock entry from the host client shell, and add Console administration panels if operators need content moderation.

{% under-the-hood title="Under the hood" targetEntity="service:apps/widgets-api" %}
Hosts proxy browser requests over same-origin `/api/widgets/*` routes to `apps/widgets-api` using Core-issued scoped service credentials (`widgets.service.use`) rather than a shared static key. Administrative Notepad mutations write a `widget_audit_events` row in the same database transaction.

{% source path="packages/widgets/src/catalog.ts" symbol="widgetCatalog" role="owner" /%}
{% source path="packages/widgets/src/catalog.ts" symbol="resolveAccessibleWidgetIds" role="enforcer" /%}
{% source path="apps/widgets-api/src/lib/auth/scoped-auth.ts" symbol="authorizeWidgetsScope" role="enforcer" /%}
{% source path="apps/widgets-api/prisma/schema/notepad-note.prisma" symbol="NotepadNote" role="owner" /%}
{% /under-the-hood %}
