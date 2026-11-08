# Projects product boundary

Status: accepted implementation direction, 2026-11-03.

> **Amended by [035 — Projects editions](035-projects-editions.md) (2026-11-07).** This repository is Projects Community. Projects Cloud is composed in the 876 monorepo from a pinned commit. 876 provider implementations, Time Tracking, Project Finance and Client Portal move to Cloud. Provider selectors default to `local`. The "no route injection" rule below means no *runtime* injection: build-time extension slots are allowed.

The standalone Projects repository is the canonical product implementation. It
owns the web application, API, domain services, database/migrations, product
manifest, SDK, MCP and CLI. The 876 monorepo must not recreate those implementations.

The product is currently named **Projects**. Public package naming remains
unchanged while decoupling proceeds. The private integration package is
**@876/projects-hosted**, which cannot shadow the public SDK.

## Dependency direction

The product owns generic provider and extension contracts and working local
implementations. The private distribution consumes those public contracts and
implements hosted identity, entitlements, Storage, Work and other integrations.
The product must not import private packages, monorepo source or service databases.
Environment variables configure installed implementations; they do not provide
private code. Hosted UI extensions must be compiled into the web build.

The existing src/server/providers registry is the composition owner. Extend
and narrow it; do not build another provider framework. Business policy and
persistence stay in src/server; Next.js and MCP are adapters.

## Metadata and commercial authority

sdk/src/product.ts owns product modules, permissions, settings and navigation.
Hosted app identity, commercial module selection, plans, prices and subscription
records are not part of that manifest. Core owns hosted app access, roles and
assignments. Billing owns financial execution. Community identity records
remain local-provider records and must not mirror hosted 876 users/roles.

The private projection is assembled by API/Console hosts, not imported by
the foundational Core package. Core permission resolvers receive a catalog as
data. Avoid Core/hosted-package dependency cycles and duplicated vocabulary.

The existing milestones commercial key represents the product capability now
named goals: the product migration
20261026130000_rename_milestones_to_goals establishes this correspondence.
The hosted projection must preserve commercial record IDs and plan grants.
Teams is a new declaration and must not silently acquire a commercial grant.
See [reconciliation](../implementation/standalone-decoupling/catalog-reconciliation.json).

## Provisioning and lifecycle

Initial Core provisioning contains only the three standard app-role resources.
Reuse published application profiles and existing activation materialization.
Staff is the only default; only authorized organization administrators receive
the selected administrative role through the existing Core lifecycle. Preserve
explicit/revoked assignments and custom roles.

Entitled, Access configured and Tenant ready are distinct states. The existing
Projects bare tenant ensure creates mandatory tenant state only. Explicit
onboarding adds triage/workflow content; roles-only activation must not call
either implicitly. Any later mandatory tenant internals are a separate
documented lifecycle step. Suspension does not delete Projects data.

## Hosted-first features

Hosted integrations may remain private. Hosted-first generic features may be
promoted to the public product, transferring implementation ownership and deleting
the private copy. There is one implementation of each shared domain capability.
Shared security fixes are not delayed with feature promotion.

No arbitrary plugin/route injection system, second Projects application, parallel
role authority or new schema/manifest/payload version fields are introduced.
Preserve existing financial, identity and historical registration data.

## Guardrails

The product manifest tests validate identity, settings and navigation references.
SDK boundary tests follow executable imports transitively and exercise forbidden
fixtures, with a nonzero scan assertion. Extend equivalent guards for domain/
provider and Console/datastore boundaries as those owners migrate. An inventory
is not itself an authorization boundary.

Before hosted catalog cutover, rehearse pinned-package upgrade and rollback
against isolated data, preserving stored permission identity and operator choices.
No live migration, deployment, history rewrite or visibility change is authorized
by structural refactoring.
