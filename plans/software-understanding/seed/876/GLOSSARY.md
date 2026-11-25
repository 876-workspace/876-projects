# 876 Platform

Shared domain terms used across 876 applications, identity, access control, and platform services. Draft for owner review before moving into `/root/projects/876/GLOSSARY.md`.

## Language

**Account**: The top-level 876 identity and billing root (`$876`) held by a person or business across applications.
_Avoid_: profile, login, root tenant

**Organization**: A business or team tenant inside 876 that owns memberships, app assignments, settings, and operational records.
_Avoid_: company, workspace, tenant

**Workspace**: The working area where a member accesses an organization's enabled applications and data. _(Owner to confirm exact distinction from Organization in user-facing copy.)_
_Avoid_: org, account, portal

**Member**: A person with an active membership in an organization, granted roles and app access by organization administrators.
_Avoid_: staff user, employee, seat

**Guest**: An external collaborator invited to specific resources without full organization membership visibility.
_Avoid_: external user, contractor, viewer

**Role**: A named collection of permissions assigned to a member within an organization or application.
_Avoid_: group, access level, tier

**Permission**: A single capability checked by the owning service before allowing a read or write operation.
_Avoid_: UI toggle, claim, scope flag

**App Assignment**: The record granting an organization or member access to a specific 876 product application.
_Avoid_: license, install, app flag

**Team**: A named group of organization members used to scope project access and responsibilities.
_Avoid_: department, role group, squad

**Entitlement**: A commercial or plan-level grant determining which modules, features, or limits an organization may use.
_Avoid_: feature flag, permission, subscription tier

**Feature Flag**: An operational rollout switch controlling whether a capability is enabled for an organization, team, or environment.
_Avoid_: entitlement, permission, setting

**Product Area**: A user-facing section or module an organization can switch on within an application, such as Invoices or Quotes.
_Avoid_: sub-app, menu group, plugin

**Minor Unit**: The smallest indivisible integer unit of a currency (for example cents for JMD or USD) used to store and calculate money without floating-point rounding drift.
_Avoid_: cents, decimal amount, float price

**Currency**: An ISO 4217 monetary unit configured with precision and display formatting for commercial transactions.
_Avoid_: money type, forex unit, symbol

**Fiscal Year**: The twelve-month accounting period an organization uses for financial reporting, defined by its start month.
_Avoid_: tax year, calendar year, reporting cycle

**Opaque ID**: A prefixed identifier referencing a record owned by another service without database-level joins or foreign keys.
_Avoid_: foreign key, raw UUID, internal ID

**Service Client**: A server-side typed client authenticated as a first-party 876 application calling another service's API.
_Avoid_: internal fetch, admin SDK, backdoor client

**Storage Object**: A file stored under canonical 876 Storage ownership and referenced by key rather than raw provider URL.
_Avoid_: S3 path, blob link, upload file

**Customer Portal**: The self-service web surface where an organization's external customers view documents, approve quotes, or pay invoices. _(Owner to confirm whether Portal is shared platform vocabulary or Invoice-specific.)_
_Avoid_: client dashboard, guest site, public link
