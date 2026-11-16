---
id: D06
status: proposed
date: 2026-11-16
amends: PD-D28
---

# D06: Menu labels and titles use Stripe's language; operation labels are computed

## Context

PROJ's API reference menu shows uppercase groups from URL segments (API, AUTH, INTERNAL, MCP, ORGANIZATIONS), a method badge in front of a title that repeats the method ("GET  GET /api/delivery/fleet"), file descriptions as titles ("Delivery HTTP Router and Controller", "POST extension job and extension router mounts", "MCP TOOLS/CALL (JSON-RPC TOOL HANDLER)"), labels wrapping to four lines, and a horizontal scrollbar. Stripe's menu under Invoices reads "The Invoice object · Create an invoice · Update an invoice · Retrieve an invoice · List all invoices · Delete a draft invoice · Finalize an invoice · … · Void an invoice", with no methods or paths (verified 2026-11-16, report D §1.5).

## Decision

### Computed by the API (`docs.catalog.ts`), for existing and new pages alike

- **Operation label**, in this order of preference:
  1. the page's `sidebarLabel`;
  2. for the five standard operations, computed from the operation and the resource's singular noun: create → "Create a/an <noun>", retrieve → "Retrieve a/an <noun>", update → "Update a/an <noun>", list → "List all <plural>", delete → "Delete a/an <noun>";
  3. for other operations, the OpenAPI `summary` without its trailing full stop, cut at its first comma or "visible to"/"for the" clause when longer than six words;
  4. the page title, if it passes the title rules;
  5. otherwise the page title in a group named **Other operations**, flagged in Maintain.

  (Amended in Phase 0, 2026-11-16: `integration.json`'s 22 operations all have summaries, but they are sentences such as "List projects visible to the integration client." Stripe's labels for standard operations are the computed form, "List all projects", so the computed label comes before the summary.)
- **Group (resource)**, in this order of preference: the OpenAPI tag (none exist in `integration.json` today, Phase 0); the nearest `api-resource` entity's name; the path segment title-cased as a plural noun. Group headings render in Title Case, never all caps, never "API" or "Internal".
- **Categories above resources** (Stripe's "Core Resources", "Billing") come from the Product Area of the resource entity, when one exists.
- **No method badge in the menu.** The method and path appear on the page beside the operation title and in the code panel.
- **MCP tools** are labelled with the tool's human title, or its description's first clause, with the tool name shown on the page. **Errors** are labelled with a human title, and the code is shown on the page.
- Labels wrap to at most two lines and are never truncated mid-word. The menu never scrolls sideways.

### Stored, for new writes (D09 checks them)

- A page may carry `sidebarLabel` (at most 35 characters, 1–4 words). The menu uses it when present. The title stays self-contained for search.
- Title rules, installed in guidance (`guidance/agent-text.md` §1):
  1. Guides start with an imperative verb, in sentence case.
  2. A concept or lifecycle page is "How <things> work" or a plain noun.
  3. An API object is "The <Name> object". An operation is "<Verb> a/an <noun>".
  4. An SDK method is "<Verb> <object phrase>".
  5. No HTTP verbs, paths, file names, code identifiers or all-caps words, and no endpoint, route, router, controller, handler, service, evaluator, BFF, module or helper, in reader titles.
  6. At most 65 characters.

### Rewrites that show the rules (not applied to stored pages, D02)

| Today | Computed or future |
| ----- | ------------------ |
| GET /api/delivery/fleet | For maintainers › Web app routes › "Retrieve fleet status" (D07) |
| Sign-in methods and OIDC sign-in endpoints | Sign-in › "List sign-in methods", "Start an OIDC sign-in", "Complete an OIDC sign-in" (virtual anchors, D07) |
| GET guidance version | Guidance › "Retrieve the guidance version" |
| Execution rule evaluator | Knowledge base › "How execution rules work" |
| registerExtensionResources and client.extensions | SDK › Extensions › "Register extension resources" |

## Why

The menu is computed, so fixing the computation fixes every Project at once without touching stored pages. Title rules plus checks stop new pages from reintroducing the problem.

## Rejected

- Asking agents to rename existing pages (D02).
- Keeping the method badge "as low-emphasis metadata" (Codex). Stripe does not show it in the menu, and it was half of the clutter in the screenshot.
