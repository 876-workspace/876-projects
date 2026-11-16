---
id: D10
status: proposed
date: 2026-11-16
amends: PD-D05, PD-D22
---

# D10: Page kinds follow Stripe's page anatomies; new `message` kind; failure sections on integrations and guides

## Context

Templates today list fields and generic sections. The `business-rule` reader sections are "In plain words · Rule · Inputs and outcome · Edge cases · Where it is enforced · Open questions" (`sdk/src/docs-templates.ts`), which the owner read as mechanical. Stripe's "How Invoicing works" (verified, report D §1.8) uses:

1. a lifecycle list;
2. a status table (Status · Description · Possible actions);
3. a section per state with Dashboard and API tabs;
4. a worked example in money;
5. a compliance callout;
6. See also.

Its "Send customer emails" guide opens with a list of every email and when it is sent. 876 Invoice's next work is email, SMS, reminders, PDFs, branding and Google connection, where "the real integration and error boundaries start".

## Decision

Reader sections per kind (fields keep their keys where they exist, and new fields are added with levels and tiers per D05):

| Kind | Reader sections, in order |
| ---- | ------------------------- |
| `business-rule` | Rule · When it applies · Worked example · Cases and outcomes · What the user sees · What can go wrong · (detail) How it's built |
| `workflow` | Lede · Lifecycle (numbered, plus a state diagram exhibit when there are more than four states) · Statuses (Status · What it means · What you can do) · Changes that are not allowed · Badges in the app (labels such as "Overdue" that are computed from a status, not stored) · one section per stage · Worked example · See also |
| `how-to` | Lede · Before you begin (only when needed) · Steps (with "In <App>" and "With the API" tabs when both exist; a "What this affects" callout before any step that deletes or disconnects) · What happens next · When something goes wrong · Test it · See also |
| `integration` | What connecting does · Limits (stated first: sizes, counts, rates, expiry) · Connect (steps) · Permissions requested and why · What we store and for how long · Disconnect, and what keeps working afterwards · When the connection breaks (Situation · Is the outcome certain · What the system does · What the user sees · What to do) · See also |
| `message` (new) | What it is · When it is sent · Who receives it · Channel · Contents and template variables · Attachments · Turn it on or off · Delivery statuses (from sent to delivered, bounced or failed) · When delivery fails · Sending twice (how a retry avoids a duplicate) · Example |
| `permissions` (amended) | Lede · Action × role grid (one row per action, one column per role, a tick or a cross) · Rules that always hold (for example "the last owner cannot be removed") · Which records each role reaches · (detail) Where it's checked |
| `endpoint` | Lede · Parameters (path, query, header, body) · Returns · Errors · Side effects (events, messages, writes) · See also. Auth renders as one plain sentence under the lede |
| `data-model` (object) | Lede · Attributes (name · type · flags · sentence; each enum value with its own meaning) · right column: full example |
| `feature` | Unchanged sections from PD-D22, with "Where it's used" replacing raw entry-point sources |

- `message` documents every email, SMS, push and in-app notification a product sends. It belongs to the **Emails and messages** group of the product's Knowledge base (PD-D27's set table gains `message` under Knowledge base, grouped by Product Area).
- `how-to` and `integration` require "When something goes wrong" at `standard` depth.
- Each template has **one filled example page and one bad example page**, installed in guidance (`guidance/agent-text.md` §3). `compactDocsTemplate()` returns the skeleton, the good example and the eight-point checklist with the template (report C §3.2), within its existing size budget.
- `DOCS_ARCHETYPES` is retired if the code map confirms it no longer drives navigation (it still holds the retired "Live"). Otherwise its "Live" entry is removed.

Sources for the amended rows: report B §3 and §5–6 (Plaid's failure layout, Twilio delivery statuses, Postmark's limits strip, Stripe's invoice transition rules, Shopify's badges versus stored statuses, GitHub's Action × role grid, Notion's deletion warnings).

## Why

Fixed headings and one example per kind are what make a small model produce the same page as a frontier model (report C §3.1). Messages and failure sections cover exactly the work Invoice starts next.
