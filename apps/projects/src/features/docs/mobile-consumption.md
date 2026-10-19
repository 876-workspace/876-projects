# Docs mobile consumption contract

M23: mobile consumes the same Docs model as desktop with its own
presentation. There is no second content store, no mobile-only API, and no
mobile-only logic. A future Apple-style native client builds on exactly
these reads.

## Reads (all project-scoped, internal key + `documentation` module)

| Need               | Route                                              |
| ------------------ | -------------------------------------------------- |
| Navigation tree    | `GET /docs/pages`                                  |
| Page detail        | `GET /docs/pages/by-key?key=<key>`                 |
| Page by id         | `GET /docs/pages/<pageRef>`                        |
| Revision history   | `GET /docs/pages/<pageRef>/revisions`              |
| Reviewer draft     | `GET /docs/pages/<pageRef>/review`                 |
| Search             | `GET /docs/search`                                 |
| Coverage/backfill  | `GET /docs/coverage`                               |

The SDK mirrors these under `client.docs` (`pages`, `pageByKey`,
`revisions`, `search`, `coverage`). `docs_context` carries a bounded
coverage summary (`counts` + up to 5 `next` candidates) for agents.

## Deep links

Canonical page URLs are key-addressed and stable across renames of
unrelated pages:

`/projects/<projectId>/docs/<page key segments>`

Resolve any deep link server-side through `GET /docs/pages/by-key`.
Aliases (`ProjectDocsAlias`) preserve renamed keys; clients must not
hard-code page ids in shared links.

## Payload notes for mobile renderers

- Sections arrive ordered with `owner`. `owner: 'authored'` is prose;
  `generated-*` is machine reference — render it as reference tables/code,
  never as editable prose.
- Freshness: `sourceFingerprint` + `verifiedRevision`/`verifiedAt` on
  sections; coverage states (`stub`, `outline`, `documented`,
  `possibly-stale`, `needs-review`) per entity from `/docs/coverage`.
- Visibility: `internal` vs `customer` applies to pages and sections.
  Customer surfaces render `customer` only.
- Drafts: normal readers see published state. Draft content is available
  only through the reviewer view.

## Client responsibilities

- Bottom safe-area insets on long-form content and fixed chrome.
- Narrow-viewport navigation: collapse the tree into a disclosure or
  sheet; keep search and deep links reachable.
- No layout sharing with desktop: same truth, mobile presentation.
