# GitHub and 876 Projects issue preparation

**876 Projects synchronization completed at the user's request on 2026-10-04.** The verified Projects issue identifiers and existing-issue comment links are listed below. All newly created work items remain in Backlog. No GitHub issue was created or published; the GitHub descriptions below remain drafts. Creating tracker issues did not authorize implementation or create a delivery run.

`FOUND-*` and `FUT-*` below are local planning keys, not tracker IDs. Projects IDs below were verified from MCP create/get results. Existing issue identifiers were retrieved from 876 Projects and enriched with comments where noted. Do not infer GitHub IDs or URLs from Projects IDs. Future items remain in Backlog and are not authorized for implementation by their presence in the tracker.

## Verified 876 Projects mapping

The foundation initiative is **EVNT-397 — 876 Events foundation: separate surfaces and customer invitations/linking** (Epic, Backlog). It has five child work items, each Backlog:

| Local key | 876 Projects issue                                                           | Type | Notes                                                                        |
| --------- | ---------------------------------------------------------------------------- | ---- | ---------------------------------------------------------------------------- |
| FOUND-01  | EVNT-398 — Separate Events public, personal and organizer code boundaries    | Task | Includes route/auth migration and boundaries.                                |
| FOUND-02  | EVNT-399 — Define verified customer linkage for one 876 human identity       | Task | Existing consumer/enterprise identity proof; no login/context switching.     |
| FOUND-03  | EVNT-400 — Establish Events customer API and bounded SDK                     | Task | Reconcile EVNT-203, EVNT-227 and EVNT-370.                                   |
| FOUND-04  | EVNT-402 — Restrict Events customer directory and archive to Events profiles | Bug  | Isolate Events listing/archive and safe historical migration.                |
| FOUND-05  | EVNT-401 — Invite customers and link verified existing 876 identities        | Task | Invitation lifecycle, recipient proof and recoverable cross-service linking. |

Issue numbers reflect actual Projects responses; create order was concurrent, so FOUND-04 is EVNT-402 and FOUND-05 is EVNT-401.

| Deferred key | Existing/new 876 Projects record                                                                                                     | How the full specification is retained                                                                                                                                                 |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FUT-01       | ENT-15 — Implement personal identity contexts and secure Consumer/Enterprise switching                                               | New Task in ENT, the Core/Account boundary project. EVNT-266 and EVNT-277 are related Consumer web/auth work and have clarifying comments; they do not own the Core context lifecycle. |
| FUT-02       | EVNT-267 — Discovery, Location & Event Search; EVNT-268 — Public Event, Organizer & Venue Storefronts                                | Added comments with publication/discovery ownership, privacy, cache/media, and acceptance boundaries.                                                                                  |
| FUT-03       | EVNT-270 — Consumer Ticket Wallet & My Events; EVNT-271 — Consumer Ticket Checkout                                                   | Added comments covering admission vs invitation, Billing/Events ownership, capacity, checkout recovery, complimentary issuance, wallet and acceptance cases.                           |
| FUT-04       | EVNT-403 — Define business event purchasing, venue clients and settlement boundaries                                                 | New Task in EVNT; coordinated with existing EVNT-94 customer model and its B2B/venue work. Added a scope comment to EVNT-94.                                                           |
| FUT-05       | EVNT-404 — Support user-scoped consumer plans alongside organizer plans                                                              | New Task in EVNT; Core/Billing ownership and personal/org subject separation.                                                                                                          |
| FUT-06       | EVNT-203 — Events API & Typed Client Bounded Context; EVNT-48 — Event Mobile / PWA Attendee Experience                               | Added portability/PKCE/SDK/security comments. Native app work remains deferred.                                                                                                        |
| FUT-07       | HR-10 — Preserve personal identity through Careers hiring and HR membership provisioning                                             | New Task in HR, the owning project; ADR 030 and Core identity boundary retained.                                                                                                       |
| FUT-08       | ENT-14 — Add explicit consent for sharing personal identifiers                                                                       | New Task in ENT, the Enterprise/Account boundary project; Core/Storage ownership and consent constraints retained.                                                                     |
| FUT-09       | EVNT-405 — Design controlled ticket resale after holder transfer foundation; EVNT-325 — Implement consumer ticket transfer lifecycle | New resale Task; transfer remains its own prerequisite. Added comment to EVNT-325 separating transfer from resale.                                                                     |

Existing EVNT-370 was not duplicated; a comment links it to EVNT-397/EVNT-400 and records the provisioning dependency. All new future records remain Backlog. Existing issue statuses were not changed. No GitHub relationships, delivery runs or execution records were created.

## Foundation issue payloads

Use one parent initiative: **876 Events foundation: separate surfaces and implement customer invitations/linking**. Its acceptance is the foundation acceptance in `plan.md`; explicitly exclude consumer login, switching, event/ticket/venue operations, checkout, plans and mobile. Create separate delivery units within the foundation according to the phase/PR map, not one monolithic implementation run that includes future work.

| Local key | Proposed title/type                                                                | Scope and completion                                                                                                                                   | Dependencies / detail                       |
| --------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------- |
| FOUND-01  | EVNT-398 — Separate Events public, personal and organizer code boundaries — Task   | Namespace organizer pages/auth, separate layout ownership, preserve existing auth, finite redirect map; no consumer login                              | Phase 0 brief                               |
| FOUND-02  | EVNT-399 — Define verified customer linkage for one 876 human identity — Task      | Existing-auth proof contract supports consumer and enterprise humans without duplicate identities; business proof distinct                             | FOUND-01 route contract; Phase 1 brief      |
| FOUND-03  | EVNT-400 — Establish Events customer API and bounded SDK — Task                    | Service-owned profiles/invites, real scope/tenant checks, thin BFF, portable typed client; no speculative domain modules                               | FOUND-02; Phase 2 brief; reconcile EVNT-370 |
| FOUND-04  | EVNT-402 — Restrict Events customer directory and archive to Events profiles — Bug | Only Events-enrolled customers list; archive leaves shared Billing/customer state intact; provenance-based backfill                                    | FOUND-03; Phase 3A; evidence in review.md   |
| FOUND-05  | EVNT-401 — Invite customers and link verified existing 876 identities — Task       | Invite/accept/decline/resend/revoke, external/business alternatives, proof/replay protection, durable recovery; no account creation or ticket issuance | FOUND-02/03/04; Phase 3B                    |

These foundation items are substantial repository work. GitHub publication was not requested; tiny steps, test fixes, model assignments and verification runs remain Delivery records. The Projects synchronization created EVNT-397 and the five child issues listed above.

## Deferred GitHub issue descriptions

Each description below is a publication draft. The later agent should replace local dependencies with actual links and add a durable design link. Include **Not part of the current foundation; do not implement until separately assigned** at the top of every published issue.

### FUT-01 — Add personal authentication and secure personal/enterprise context switching

Type: Feature. Suggested ownership: Core/Account with Events integration; do not assume the Core project key.

Problem: a person needs to attend personally and manage organizations without duplicate identities or inappropriate organizational access. Foundation customer linking does not provide personal login or context switching.

Expected behavior: separate consumer/enterprise enrollment and authentication contexts sharing Core user identity; explicit activation and Core-issued switching; independent personal recovery for employer-managed SSO; live organization permissions; safe cross-tab and token revocation behavior. Account selection, context selection and organization selection remain distinct.

Implementation outline: audit current sessions/providers, settle minimal lifecycle ownership, introduce compatible context/token binding, implement consumer login, then switch UI and cache isolation. Preserve user IDs; no email-based merges or `crossRealm` elevation. Acceptance includes revoked/expired credentials, removed memberships, SSO recovery, forged scope, duplicate activation and stale-tab mutation rejection.

Dependencies: foundation identity contract. Specification: `future-backlog.md`, FUT-01. Suggested Projects children: provider/identity audit; consumer auth; lifecycle migration; context operation; UI/rollout verification. Keep true account consolidation a separately reviewed child.

### FUT-02 — Build organization event publication and public discovery

Type: Feature. Ownership: Events.

Problem: the foundation contains only separated surfaces/customer capability; organizers cannot yet publish and consumers cannot browse/save real events.

Expected behavior: organizations with publication authority create and publish; consumers browse published public records and save events to self. Organizer branding and venues are operational resources, not identity. Browsing does not create a customer.

Implementation outline: event/organizer models, publication permissions, safe public serializer and SDK, discovery/search/SEO and private cache/media isolation. Acceptance includes draft/private exclusions, cross-org denial, cancelled events, slug/timezone boundaries and self-only saves.

Dependencies: foundation service; FUT-01 for personal saved events. Specification: FUT-02. Split publication and discovery delivery runs. Full venue booking is FUT-04.

### FUT-03 — Add ticketing and customer complimentary-ticket issuance

Type: Feature. Ownership: Events with Billing dependencies.

Problem: inviting/linking a customer currently grants no admission. A future organizer needs to issue a complimentary ticket or fulfill a verified purchase, and the consumer needs a personal ticket library.

Expected behavior: distinct customer invitation vs ticket grant, buyer vs attendee, explicit capacity and issuance permissions; free/comp/personal paid workflows, claims, ticket history and online check-in. Initial paid checkout requires supported authenticated personal identity.

Implementation outline: Events holds/admissions with canonical Billing sellable/price/order/payment references; durable outbox/inbox, webhook deduplication, late-payment recovery, exactly-once issuance effect and refund invalidation. Separate UI action from Invite customer. Acceptance includes oversell prevention, comp denial, payment replay/late success, dependency recovery, wrong-holder claim and duplicate scan rejection.

Dependencies: FOUND-05, FUT-02, FUT-01; supported Billing contracts and commercial inputs. Specification: FUT-03. Children: admission/capacity contract; Billing integration; comp issuance from customer; wallet/claims; online scanning; refund/reconciliation. Guest checkout/offline scanning/reserved seating stay separate future scope.

### FUT-04 — Support business buyers, venue bookings and settlement

Type: Feature. Ownership: Events/Billing; separate delivery runs per workflow.

Problem: companies and venue clients cannot be represented correctly by forcing every buyer into a personal account.

Expected behavior: an authorized member purchases on behalf of an organization, while attendees remain people; venue clients have resource-scoped access; seller and buyer data remain isolated. Canonical customer/contact and financial truth stays in Billing.

Implementation outline: buyer-side authority and explicit party choice; venue inquiry/proposal/reservation/portal; Billing deposits, fees and settlement with approved commercial policies. Acceptance includes personal/company separation, no seller-workspace grant, employment departure, booking conflicts and refund/payout reconciliation.

Dependencies: FUT-03 for ticket purchases; commercial/provider/payout decisions. Specification: FUT-04. Do not couple all venue functionality to the foundation permission/profile work.

### FUT-05 — Support user-scoped consumer plans alongside organizer plans

Type: Feature. Ownership: Core entitlements/Billing, Events consumer surface.

Problem: Core subscriptions/billing accounts currently require organizations; a consumer plan must not require a fabricated company or reuse organizer authority.

Expected behavior: separately owned personal and organization plans; personal premium grants no publication rights; plan expiry does not erase valid purchased tickets.

Implementation outline: inventory entitlement assumptions, design validated personal/org subject ownership, preserve org compatibility and reuse one billing engine. Define benefits/prices before launch. Acceptance covers subject isolation, renew/cancel/retry, migration and retained ticket access.

Dependencies: FUT-01; benefit/pricing decisions. Specification: FUT-05. Ticket purchases and seller-offered attendee memberships remain distinct concepts.

### FUT-06 — Build native Events access and consumer-app ticket projection

Type: Feature. Ownership: future mobile host and Events SDK/API.

Problem: web-only ticket functionality eventually needs mobile access and a unified personal account surface.

Expected behavior: native public discovery and authenticated personal tickets using the same APIs/SDKs, Core PKCE and secure token storage; standalone consumer app uses self-authorized projections.

Implementation outline: native public-client registration/auth, SDK transport, deep links, wallet/cache and notifications. No mobile business-logic fork or embedded service secrets. Acceptance includes revoke/refresh/audience, deep-link ownership, account-switch cache clearing and offline display limitations.

Dependencies: FUT-01/02/03. Specification: FUT-06. **No mobile scaffolding or screens in the current foundation.**

### FUT-07 — Preserve personal identity through Careers hiring and HR membership provisioning

Type: Feature. Ownership: Careers/HR/Core; link Events initiative for context only.

Problem: a consumer applying to a job must retain their identity and personal data when becoming a worker or enterprise member.

Expected behavior: explicit candidate→worker/employment→optional membership transition under ADR 030, idempotent orchestration, verified pre-existing record linking, self-authorized payroll notifications and independent employment/access termination.

Implementation outline: domain-owned opaque references, durable hire workflow and minimal Core projections; no employment/payroll data in Events or Core directory metadata. Acceptance covers duplicate hire, delayed provision, existing identity, payroll isolation and retained personal access after exit.

Dependencies: actual Careers/HR scope and FUT-01 where personal access is needed. Specification: FUT-07. This is a separate product initiative.

### FUT-08 — Add explicit personal-identifier sharing consent

Type: Feature; internal detail may require restricted publication. Ownership: Core/Storage and future Careers/HR.

Problem: future job acceptance may need personal IDs, but customer linkage or hiring must not grant blanket disclosure.

Expected behavior: user-controlled grant specifying recipient, purpose, fields/files and expiry/revocation; Core remains identifier owner, Storage private-file owner; normal reads masked and disclosures audited.

Implementation outline: audit current identifier encryption/self-service/disclosure, add scoped consent and policy gates, preserve recipient retention rules. Acceptance covers wrong app/org/purpose, expired/revoked grants, private object access and audit. No real identifiers or security-sensitive incident details in GitHub body.

Dependencies: Core disclosure review and separately approved data-handling policy. Specification: FUT-08. No personal-ID capability in Events foundation.

### FUT-09 — Add ticket transfer foundation and evaluate controlled resale

Type: Feature. Ownership: Events/Billing.

Problem: future holders may need to transfer or resell eligible tickets, which requires more than customer/account linking.

Expected behavior: accepted holder transfer with old credential invalidation and immutable payer history; resale only under explicit eligibility/fraud/payment policy.

Implementation outline: ownership history and transfer first, then separate resale market/settlement design. Acceptance includes concurrent claims/listings, invalid old credential, organizer restrictions and refund/payout interactions.

Dependencies: FUT-03, stable financial/transfer contracts and approved policies. Specification: FUT-09. Keep resale deferred; no tables/namespaces now.

## Existing issue references to reconcile later

From `apps/events/plan.md`, not remotely verified:

- EVNT-239 foundation epic; EVNT-354 scaffold task; EVNT-373 error-contract epic. Search for more recent customer work before creating FOUND-03/04/05.
- EVNT-370 permission catalog/standard roles/provisioning: a foundation dependency; extend/reuse rather than duplicate.
- EVNT-371 least-privilege Storage; EVNT-384 Work scope/access; EVNT-243 Widgets: do not pull these into customer scope without an actual dependency. Invitation delivery requires the real communications contract, not speculative Work/Widgets setup.
- EVNT-372 country support in session-backed org bootstrap: evaluate only if existing organizer route move exposes it; not a reason to rebuild signup.
- EVNT-369 identity-first enterprise signup: compare to FUT-01 and link overlapping scope rather than assume it is equivalent.
- EVNT-383 Vercel project and EVNT-389/390 historical environment/PR work: status unknown, no live operational changes authorized here.
- EVNT-216 onsite scanning/camera policy: link FUT-03's later scan work; do not implement now.

Additional deferred cleanup: remove temporary organizer redirects when consumer routes take over; reconcile stale historical SDK/auth/Billing paths; assess customer-registry extraction criteria without extracting it during this foundation; identity merge/recovery; bulk customer import; offline scanning; guest checkout. Promote only independently substantial items to GitHub.

## GitHub publication remains separate

1. Do not create or publish GitHub issues unless separately asked. The repository's publication policy requires a reviewed preview, and the current task requested Projects MCP only.
2. If publication is later requested, search open and closed GitHub issues first and use the mapping above to reuse Projects issue relationships. Cross-product items belong in their owning projects; never duplicate the EVNT-370 provisioning work.
3. Keep future work explicitly deferred and outside current implementation. Projects Backlog status is already set; do not create runs/executions or mark work complete until implementation is separately assigned.
4. Move durable future specifications to a permanent architecture/product document before temporary `docs/delivery` cleanup. GitHub bodies must not depend on a deleted delivery path and must not include model provenance, transcripts or private data.
5. Record any later publication IDs only after the integration confirms them. GitHub state and Projects/Delivery completion remain independent.

The Projects synchronization is complete. Do not launch implementation simply because issues now exist.
