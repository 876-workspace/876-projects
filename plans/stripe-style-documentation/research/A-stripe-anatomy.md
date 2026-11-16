# Stripe Documentation Anatomy (PROJ-238 — Research A)

Empirical anatomy of Stripe Documentation (`https://docs.stripe.com`, `https://docs.stripe.com/api`, `https://docs.stripe.com/js`, `https://docs.stripe.com/cli`, and linked `https://stripe.dev` / GitHub SDK references) compiled to inform an 876 documentation standard optimized for a **non-coder product owner** (alongside engineering and AI consumers).

---

## 1. Overview & Methodology

### Purpose
This report consolidates empirical structural, navigational, stylistic, business-rule, error/webhook, and API/SDK reference observations across Stripe's live documentation system (`docs.stripe.com`). It provides:
- Verified top-level navigation, homepage band architecture, and verbatim product & API reference sidebars.
- 22 concrete, AI-followable sidebar & reference rules derived from a 2,089-node sidebar corpus and `/api` inspection.
- 11 empirical page anatomy templates covering every Stripe documentation archetype.
- Quantitative prose measurements (`183` paragraphs / `340` sentences), lifecycle/error/webhook patterns, and prioritized **Copy vs. Do Not Copy** guidance for a non-coder product owner documentation system.
- A complete HTTP(S) source ledger and explicit `NOT VERIFIED` ledger for client-JS-only, unrendered, and 404 observations.

### Fetch, SSR, JS & Markdoc Methodology Notes
- **Locale & Content Negotiation**: All pages were fetched directly with `Accept-Language: en-US,en;q=0.9` (without this header, geolocation / content negotiation serves `de-DE`).
- **Dual Representation Inspection (`HTML` + `.md`)**: Pages on `docs.stripe.com` were inspected using both `Accept: text/html` (SSR-rendered DOM + embedded `window.__INITIAL_STATE__` JSON containing the `article` Markdoc AST, `navigation.topics`, `navigation.products`, `prefs.lang`, and `lazilyLoadedContent`) and `Accept: text/markdown` (the `.md` mirror).
- **Important HTML vs. `.md` Discrepancies (`<PlaintextOnly>`)**:
  - Product overviews (`https://docs.stripe.com/payments`, `/billing`, etc.), multi-variant guides (`https://docs.stripe.com/payments/accept-a-payment`), interactive quickstarts (`https://docs.stripe.com/payments/quickstart`), and lifecycle concept pages (`https://docs.stripe.com/payments/paymentintents/lifecycle`) embed `<Tag name="PlaintextOnly">` Markdoc nodes inside Next.js hydration JSON (e.g., *"Coding agents: install the Stripe CLI..."* and Checkout Sessions API agent prompts). These render **only** in `Accept: text/markdown` (`.md`) and are **omitted** from the visible `<article>` DOM in SSR HTML.
- **AST vs. Rendered SSR DOM Gaps**:
  - On `https://docs.stripe.com/api/customers`, the Markdoc `<EndpointList>` AST node contains `6` `<Endpoint>` items and `3` `<Event>` items (`customer.created`, `customer.deleted`, `customer.updated` linking to `/api/events/types#event_types-customer.*`), yet SSR HTML in the overview section omits the `customer.created` event items (`False` in SSR section text).
  - On `https://docs.stripe.com/api`, `window.__INITIAL_STATE__.navigation.products` contains `32` rendered groups plus `5` unrendered placeholder groups (`Provisioning`, `Extend`, `Signals`, `Data`, `Analytics`) that have `0` occurrences in SSR body HTML.
  - On `https://docs.stripe.com/api/v2/core/events/event-types`, the `.md` mirror lists `275` entries (`218` `v1.*` + `57` `v2.*`), while SSR `<article>` and `<main>` render only initial `v1.*` entries (`0` occurrences of `v2.core.` in `<article>`/`<main>`, `1,381` occurrences in hydration JSON).
- **Client-JS-Only Chrome & Legacy Reference Apps**:
  - Top-right `APIs & SDKs` and `Help` dropdowns are absent from SSR DOM; link definitions were statically verified in `docs.7aaf1e9816fcd6d9b3ee.js`, while runtime popover interaction is marked `NOT VERIFIED`.
  - `https://docs.stripe.com/js` (`298` sections) and `https://docs.stripe.com/cli` (`63` sections) run on a standalone legacy reference app (`docs-legacy-reference-statics-srv`) that outputs empty `<section class="method"></section>` stubs in SSR HTML hydrated client-side via `APIDocs.load(window.INITIAL_STATE)`. Full item schemas were extracted from `window.INITIAL_STATE`, while runtime client-JS DOM rendering is marked `NOT VERIFIED`.
  - Interactive right-hand `"On this page"` TOC link lists (`<div data-testid="toc-skeleton">`), Search modal (`Algolia`), `Ask AI` drawer, interactive Integration Builder split-panes, table live-filter `<input>` boxes, and Country/Language popovers require client-side JS and are marked `NOT VERIFIED`.

---

## 2. Docs Home & Top Navigation (`https://docs.stripe.com`)

### 2.1 Global Header & Utility Bar (Standard Docs Shell)
Verified on `https://docs.stripe.com/`:
- **Utility row (top)**:
  - `Skip to content` (`#main-content`)
  - Stripe Docs logo -> `https://docs.stripe.com/`
  - `Search` (`role="button"`, keyboard shortcut `/`, `aria-haspopup="dialog"` — Search modal results/UI: `NOT VERIFIED`, client-JS Algolia dialog)
  - `Ask AI` (`id="StripeAssistant--Header-AskAI"`, `aria-label="Stripe Assistant"` — assistant drawer: `NOT VERIFIED`, client-JS interactive)
  - `Create account` -> `https://dashboard.stripe.com/register`
  - `Sign in` -> `https://dashboard.stripe.com/login?...`
- **Primary Topic Tabs (`<nav aria-label="Documentation topics">`, 9 visible SSR tabs)**:
  1. `Get started` -> `https://docs.stripe.com/get-started`
  2. `Payments` -> `https://docs.stripe.com/payments`
  3. `Revenue` -> `https://docs.stripe.com/revenue`
  4. `Risk` -> `https://docs.stripe.com/risk`
  5. `Data` -> `https://docs.stripe.com/data`
  6. `Money management` -> `https://docs.stripe.com/money-management`
  7. `Stablecoins` -> `https://docs.stripe.com/stablecoins`
  8. `Embedded finance` -> `https://docs.stripe.com/connect`
  9. `Developer resources` -> `https://docs.stripe.com/development`
  - `More` (`aria-label="More documentation topics"`, `aria-haspopup="true"` — responsive overflow menu in client JS; exact breakpoint overflow items: `NOT VERIFIED` in headless HTTP fetch).
  - **Hidden 10th Topic**: `__INITIAL_STATE__.navigation.topics` also includes `API Reference` (`https://docs.stripe.com/api`, `hidden: true`), intentionally excluded from the topic tab strip because it sits inside `APIs & SDKs`.
- **Right-side Dropdowns** (client-JS popovers, NOT in SSR DOM; link definitions verified in `docs.7aaf1e9816fcd6d9b3ee.js`; interactive opening `NOT VERIFIED`):
  - `APIs & SDKs` (2 menu groups):
    - Group 1: `API` (`https://docs.stripe.com/api`), `Stripe.js` (`https://docs.stripe.com/js`), `CLI` (`https://docs.stripe.com/cli`)
    - Group 2 (external): `iOS` (`https://stripe.dev/stripe-ios/docs`), `Android` (`https://stripe.dev/stripe-android`), `React Native` (`https://stripe.dev/stripe-react-native`)
  - `Help`: `Support` (`https://support.stripe.com`), `Contact sales` (`https://stripe.com/contact/sales`)

> **API Reference Shell Comparison (`https://docs.stripe.com/api`)**: `/api` replaces the 9-tab product bar and `Create account` button with an **API version selector pill** (e.g., `2026-10-28.endive` on `https://docs.stripe.com/api/customers/create`), right-side top links (`API Reference`, `Docs`, `Support`, `Sign in →`), and left sidebar top controls (Stripe logo -> `/api`, `Find anything /` search trigger, and `Ask AI`). Meanwhile, `https://docs.stripe.com/js` and `https://docs.stripe.com/cli` use a dark-chrome legacy app (`docs-legacy-reference-statics-srv`) with `Search-searchbar` and **no** global `docs.stripe.com` topic header.

### 2.2 Homepage Anatomy & Product Groupings (`https://docs.stripe.com/`)
No left sidebar renders on `/` (`docs-sidebar-*` = 0 DOM nodes; `shell_features.csat = false`, `toc = true`, `action_bar = true`, while `__INITIAL_STATE__` embeds all `269` root sections in JSON). Four main content bands plus global footer:

1. **Band 1 — Hero + Sandbox Bar**:
   - `<h1>Documentation</h1>` + lede `"Explore our guides and examples to integrate Stripe."`
   - Primary links: `Get started with Stripe` (`https://docs.stripe.com/get-started/use-cases`), `Explore all products` (`#products`)
   - Quick-start utility strip: `"Sign in or create an account to load your test API keys."` + `Test cards` (`https://docs.stripe.com/testing#cards`) with 1-click copy button `4242 4242 4242 4242`.
2. **Band 2 — 3-Column Use-Case / Quickstart Strip**:
   - **Payments**: `Accept payments online` (`https://docs.stripe.com/get-started/use-cases/startup`), `Collect payments with invoices` (`https://docs.stripe.com/get-started/use-cases/invoices`), `Accept payments in-person` (`https://docs.stripe.com/get-started/use-cases/in-person-payments`)
   - **Revenue**: `Sell subscriptions` (`https://docs.stripe.com/get-started/use-cases/saas-subscriptions`), `Offer usage-based pricing` (`https://docs.stripe.com/billing/how-metronome-works-with-stripe`), `Set up the customer portal` (`https://docs.stripe.com/no-code/customer-portal`)
   - **Developers**: `Set up your development environment` (`https://docs.stripe.com/get-started/development-environment`), `Build on Stripe with AI` (`https://docs.stripe.com/agents`), `Integration quickstarts` (`https://docs.stripe.com/quickstarts`)
3. **Band 3 — `"Try it out"` Interactive CLI Playground**:
   - `7` task selector tabs (`Start a payment`, `Start a checkout session`, `Create a customer`, `Sell a product`, `Issue coupons`, `Get your balance`, `Manage taxes`) paired with live Stripe CLI request + JSON response (default: `$ stripe payment_intents create --amount 1099 --currency "usd"`), CLI install link (`https://docs.stripe.com/cli/install`), and `Learn more about Payment Intents` (`https://docs.stripe.com/payments/payment-intents`). Switching tabs beyond the default is client-JS interactive (`NOT VERIFIED`).
4. **Band 4 — `"Browse by product"` (`#products`, identical to `<ProductGrid>` on `https://docs.stripe.com/products`) — 7 categories, 27 cards total**:
   - **Payments (6)**:
     - `Payments` -> `/payments` ("Online payments")
     - `Managed Payments` -> `/payments/managed-payments` ("Stripe merchant of record solution")
     - `Terminal` -> `/terminal` ("In-person and omnichannel payments")
     - `Climate` -> `/climate` ("Carbon removal")
     - `Financial Connections` -> `/financial-connections` ("Connect users' financial accounts")
     - `Crypto` -> `/stablecoins` ("Accept, onramp, or pay out in crypto")
   - **Revenue (4)**:
     - `Billing` -> `/billing` ("Subscriptions and recurring payments")
     - `Tax` -> `/tax` ("Sales tax and VAT automation")
     - `Revenue Recognition` -> `/revenue-recognition` ("Accounting automation")
     - `Atlas` -> `/atlas` ("Startup incorporation") *(Cross-cutting quirk: `Atlas` sits under `Payments -> Beyond payments` in the sidebar, but under `Revenue` here.)*
   - **Risk (2)**:
     - `Radar` -> `/radar` ("Fraud and risk management")
     - `Identity` -> `/identity` ("Online identity verification")
   - **Data (3)**:
     - `Reports` -> `/stripe-reports` ("Financial reporting")
     - `Sigma` -> `/data/sigma` ("Custom SQL environment")
     - `Data Pipeline` -> `/data/data-pipeline` ("Data warehouse sync")
   - **Embedded finance (6)**:
     - `Connect` -> `/connect` ("Embedded finance for platforms")
     - `Account onboarding` -> `/connect/onboarding`
     - `Platform payments` -> `/connect/charges`
     - `Platform payouts` -> `/connect/manage-connected-account-payouts`
     - `Platform management` -> `/connect/dashboard/understand-your-connect-business`
     - `Tax forms` -> `/connect/tax-reporting`
   - **Money management (3)**:
     - `Issuing` -> `/issuing` ("Card creation")
     - `Treasury` -> `/treasury` ("Building blocks for financial services")
     - `Capital` -> `/capital` ("Business financing") *(Note: `Issuing` and `Capital for platforms` sit in the `Embedded finance` sidebar, while `Money management` has its own topic tab at `/money-management`.)*
   - **Prebuilt components (3)**:
     - `Payment Links` -> `/payment-links` ("No-code payments")
     - `Checkout` -> `/payments/checkout` ("Prebuilt, Stripe-hosted checkout page")
     - `Elements` -> `/payments/elements` ("Secure frontend UI components")
5. **Global Footer**:
   - `Contact Support` (`https://support.stripe.com/`), `Discord` (`https://stripe.com/go/developer-chat`), `changelog` (`https://docs.stripe.com/changelog`), `Contact Sales` (`https://stripe.com/contact/sales`), `Read llms.txt` (`https://docs.stripe.com/llms.txt`), `Powered by Markdoc` (`https://markdoc.dev`), plus Country & Language selector buttons (client-JS popovers; `NOT VERIFIED`).

---

## 3. Verbatim Sidebar Catalogue

### 3.1 Product Documentation Sidebars (`docs.stripe.com`)

**Sidebar Rendering Mechanics** (verified across SSR DOM + `window.__INITIAL_STATE__.navigation.products`; all root-relative `/...` paths below resolve under `https://docs.stripe.com`):
- Each topic page renders **only** its own topic's sidebar (except `/`, which embeds all `269` root sections in JSON but renders no sidebar).
- Every topic sidebar dynamically prepends an auto-injected `Overview` link at position `0` pointing to the topic root (e.g., `https://docs.stripe.com/get-started`, `https://docs.stripe.com/development`).
- **Hierarchy tiers**: `[AREA]` (bold group header with top separator; omitted when `text=""`) -> `[SEC]` (top-level section; clickable link unless `href=""`; flat if `0–1` redundant child, chevron-expandable if `>1` distinct children) -> `(d1)` `[HDG d1]` (non-clickable sub-heading) or `(d1)` link -> `(d2)` `[HDG d2]` / link -> `(d3)` -> `(d4)` -> `(d5)`. Items with `hidden: true` or `hiddenFromNav: true` are excluded below.

#### Area A: Get started (`https://docs.stripe.com/get-started` — 94 visible items, max depth d3)
- Auto-injected top item: `Overview` -> `https://docs.stripe.com/get-started`
- [AREA] *(unheaded)*
  - [SEC] `See all products` -> `https://docs.stripe.com/products`
  - [SEC] `About the APIs` -> `https://docs.stripe.com/payments-api/tour`
    - (d1) `How PaymentIntents and SetupIntents work` -> `https://docs.stripe.com/payments/paymentintents/lifecycle`
      - (d2) `PaymentIntents API` -> `https://docs.stripe.com/payments/payment-intents`
        - (d3) `Payment status updates` -> `https://docs.stripe.com/payments/payment-intents/verifying-status`
        - (d3) `Asynchronous Capture` -> `https://docs.stripe.com/payments/payment-intents/asynchronous-capture`
      - (d2) `How SetupIntents work` -> `https://docs.stripe.com/payments/setup-intents`
    - (d1) `Checkout Sessions API` -> `https://docs.stripe.com/payments/checkout-sessions`
    - (d1) `Payment Methods API` -> `https://docs.stripe.com/payments/payment-methods`
    - (d1) `Payment Records API` -> `https://docs.stripe.com/payments/payment-records`
    - (d1) `Products and prices` -> `https://docs.stripe.com/products-prices/overview`
      - (d2) `How products and prices work` -> `https://docs.stripe.com/products-prices/how-products-and-prices-work`
      - (d2) `Manage products and prices` -> `https://docs.stripe.com/products-prices/manage-prices`
    - (d1) `Older APIs` -> `https://docs.stripe.com/payments/older-apis`
      - (d2) `Charges` -> `https://docs.stripe.com/payments/charges-api`
        - (d3) `Migrate to the new APIs` -> `https://docs.stripe.com/payments/payment-intents/migration`
      - (d2) `Sources` -> `https://docs.stripe.com/sources`
        - (d3) `Migrate to the new APIs` -> `https://docs.stripe.com/payments/payment-methods/transitioning`
        - (d3) `Migrate from legacy Cards or Sources` -> `https://docs.stripe.com/payments/payment-methods/migrate-from-legacy-cards-sources`
      - (d2) `Compare PaymentIntents to Charges` -> `https://docs.stripe.com/payments/payment-intents/migration/charges`
  - [SEC] `Stripe glossary` -> `https://docs.stripe.com/glossary`
- [AREA] `Start building`
  - [SEC] `Create an account` -> `https://docs.stripe.com/get-started/account`
    - (d1) `Set up your account` -> `https://docs.stripe.com/get-started/account/set-up`
    - (d1) `Add funds to your balance` -> `https://docs.stripe.com/get-started/account/add-funds`
    - (d1) `Account checklist` -> `https://docs.stripe.com/get-started/account/checklist`
    - (d1) `Acceptable verification documents` -> `https://docs.stripe.com/acceptable-verification-documents`
    - [HDG d1] `Account structure`
    - (d1) `Start a team` -> `https://docs.stripe.com/get-started/account/teams`
      - (d2) `User roles` -> `https://docs.stripe.com/get-started/account/teams/roles`
      - (d2) `Custom roles` -> `https://docs.stripe.com/get-started/account/teams/custom-roles`
    - (d1) `Organizations` -> `https://docs.stripe.com/get-started/account/orgs`
      - (d2) `Build an organization` -> `https://docs.stripe.com/get-started/account/orgs/build`
      - (d2) `Manage access to your organization` -> `https://docs.stripe.com/get-started/account/orgs/team`
      - (d2) `Manage SSO` -> `https://docs.stripe.com/get-started/account/orgs/sso`
      - (d2) `How customer and payment method sharing works` -> `https://docs.stripe.com/get-started/account/orgs/sharing/customers-payment-methods/how-sharing-works`
      - (d2) `Share customers and payment methods` -> `https://docs.stripe.com/get-started/account/orgs/sharing/customers-payment-methods`
      - (d2) `Supported setups` -> `https://docs.stripe.com/get-started/account/orgs/setup`
    - (d1) `Multiple separate accounts` -> `https://docs.stripe.com/get-started/account/multiple-accounts`
    - (d1) `Linked external accounts` -> `https://docs.stripe.com/get-started/account/linked-external-accounts`
    - [HDG d1] `Settings`
    - (d1) `Approvals` -> `https://docs.stripe.com/account/approvals`
    - (d1) `Profile` -> `https://docs.stripe.com/get-started/account/profile`
    - (d1) `Branding` -> `https://docs.stripe.com/get-started/account/branding`
    - (d1) `Statement descriptors` -> `https://docs.stripe.com/get-started/account/statement-descriptors`
    - (d1) `Custom email domain` -> `https://docs.stripe.com/get-started/account/email-domain`
    - (d1) `Custom domain` -> `https://docs.stripe.com/payments/checkout/custom-domains`
    - (d1) `Single sign-on` -> `https://docs.stripe.com/get-started/account/sso`
      - (d2) `Setup SSO` -> *(non-link parent)*
        - (d3) `Entra ID` -> `https://docs.stripe.com/get-started/account/sso/entra-id`
        - (d3) `Google Workspace` -> `https://docs.stripe.com/get-started/account/sso/google-workspace`
        - (d3) `Okta` -> `https://docs.stripe.com/get-started/account/sso/okta`
        - (d3) `OneLogin` -> `https://docs.stripe.com/get-started/account/sso/onelogin`
        - (d3) `Other` -> `https://docs.stripe.com/get-started/account/sso/other`
      - (d2) `Consolidate SSO` -> `https://docs.stripe.com/get-started/account/orgs/sso-consolidation`
      - (d2) `Troubleshoot SSO` -> `https://docs.stripe.com/get-started/account/sso/troubleshooting`
      - (d2) `SCIM provisioning` -> `https://docs.stripe.com/get-started/account/sso/scim`
      - (d2) `Group-based role assignment` -> `https://docs.stripe.com/get-started/account/sso/group-role-assignments`
    - (d1) `Stripe Verified` -> `https://docs.stripe.com/verified`
      - (d2) `For platforms` -> `https://docs.stripe.com/verified/verified-for-platforms`
  - [SEC] `Quickstarts` -> `https://docs.stripe.com/quickstarts`
  - [SEC] `Start developing` -> `https://docs.stripe.com/get-started/development-environment`
    - (d1) `Send your first API request` -> `https://docs.stripe.com/get-started/api-request`
    - (d1) `Build and test new features` -> `https://docs.stripe.com/get-started/test-developer-integration`
    - (d1) `Go-live checklist` -> `https://docs.stripe.com/get-started/checklist/go-live`
    - (d1) `Release phases` -> `https://docs.stripe.com/release-phases`
  - [SEC] `Build with agents` -> `https://docs.stripe.com/agents`
    - (d1) `How agents work with Stripe` -> `https://docs.stripe.com/agents/how-it-works`
  - [SEC] `Use Stripe without code` -> `https://docs.stripe.com/no-code`
    - (d1) `Find your use case` -> `https://docs.stripe.com/no-code/get-started`
    - (d1) `Create Payment Links` -> `https://docs.stripe.com/no-code/payment-links`
    - (d1) `Create a buy button` -> `https://docs.stripe.com/no-code/buy-button`
    - (d1) `Send invoices` -> `https://docs.stripe.com/no-code/invoices`
    - (d1) `Create subscriptions` -> `https://docs.stripe.com/no-code/subscriptions`
    - (d1) `Send quotes` -> `https://docs.stripe.com/no-code/quotes`
    - (d1) `Accept in-person payments` -> `https://docs.stripe.com/no-code/in-person`
    - (d1) `Pay out money` -> `https://docs.stripe.com/no-code/payout`
    - (d1) `Set up customer portal` -> `https://docs.stripe.com/no-code/customer-portal`
    - (d1) `Dashboard assistant` -> `https://docs.stripe.com/assistant`
  - [SEC] `Migrate to Stripe` -> `https://docs.stripe.com/get-started/data-migrations/overview`
    - (d1) `Migrate payment data` -> `https://docs.stripe.com/get-started/data-migrations/pan-import`
      - (d2) `Import payment methods data` -> `https://docs.stripe.com/get-started/data-migrations/payment-method-imports`
      - (d2) `Map payment data` -> `https://docs.stripe.com/get-started/data-migrations/map-payment-data`
      - (d2) `Upload supplementary data` -> `https://docs.stripe.com/get-started/data-migrations/supplementary-data`
      - (d2) `Export payment data` -> `https://docs.stripe.com/get-started/data-migrations/pan-export`
        - (d3) `Export file formats` -> `https://docs.stripe.com/get-started/data-migrations/export-file-formats`
        - (d3) `Export Bacs data from Stripe` -> `https://docs.stripe.com/payments/bacs-debit/export-data`
      - (d2) `Copy payment data` -> `https://docs.stripe.com/get-started/data-migrations/pan-copy-self-serve`
- [AREA] `Common use cases`
  - [SEC] `Overview` -> `https://docs.stripe.com/get-started/use-cases`
  - [SEC] `Accept simple payments as a startup` -> `https://docs.stripe.com/get-started/use-cases/startup`
  - [SEC] `Sell subscriptions as a SaaS startup` -> `https://docs.stripe.com/get-started/use-cases/saas-subscriptions`
  - [SEC] `Accept payments in person` -> `https://docs.stripe.com/get-started/use-cases/in-person-payments`
  - [SEC] `Send invoices to collect payments` -> `https://docs.stripe.com/get-started/use-cases/invoices`

#### Area B: Developer resources (`https://docs.stripe.com/development` — 450 non-date visible items, max depth d4), Webhooks/Events & Testing
- Auto-injected top item: `Overview` -> `https://docs.stripe.com/development`
- [AREA] `Versioning`
  - [SEC] `Changelog` -> `https://docs.stripe.com/changelog`
    - (d1) `Endive` (`/changelog/endive`), `Dahlia` (`/changelog/dahlia`), `Clover` (`/changelog/clover`), `Basil` (`/changelog/basil`), `Acacia` (`/changelog/acacia`), `Previous versions` (`99` historical date links `2024-06-20` down to `2011-06-21` at `/changelog/YYYY-MM-DD`)
  - [SEC] `Upgrade your integration` -> `https://docs.stripe.com/upgrades`
  - [SEC] `How API versioning works` -> `https://docs.stripe.com/api-versions`
- [AREA] `Essentials`
  - [SEC] `SDKs` -> `https://docs.stripe.com/sdks`
    - (d1) `How SDK versioning works` -> `/sdks/versioning`
    - (d1) `Set an API version for your SDK` -> `/sdks/set-version`
    - (d1) `Server-side SDKs` -> `/sdks/server-side`
    - [HDG d1] `Web`: `ES Module Stripe.js` (`/sdks/stripejs-esmodule`), `React Stripe.js` (`/sdks/stripejs-react`), `Stripe.js testing assistant` (`/sdks/stripejs-testing-assistant`), `Stripe.js support policy` (`/sdks/stripejs-versioning`)
    - [HDG d1] `Mobile`: `iOS SDK` (`/sdks/ios`), `Android SDK` (`/sdks/android`), `React Native SDK` (`/sdks/react-native`), `Mobile SDK support policy` (`/sdks/mobile-sdk-versioning`)
    - [HDG d1] `Terminal`: `iOS SDK` (`https://stripe.dev/stripe-terminal-ios/docs/index.html`), `Android SDK` (`https://stripe.dev/stripe-terminal-android/`), `React Native SDK` (`https://stripe.dev/stripe-terminal-react-native/`)
    - [HDG d1] `Community`: `Community SDKs` (`/sdks/community`)
  - [SEC] `API` -> `https://docs.stripe.com/apis`
    - (d1) `API v2` -> `/api-v2-overview` (d2: `Include-dependent response values v2` -> `/api-includable-response-values`, `Represent customers using Account objects` -> `/accounts-v2/use-accounts-as-customers`)
    - (d1) `Rate limits` -> `/rate-limits`
    - [HDG d1] `Authentication`: `API keys` (`/keys`; d2: `Best practices for API keys`, `Restricted API keys`, `Managed API keys`, `Organization API keys`), `Service principals` (`/service-principals`), `Workload Identity Federation` (`/workload-identity-federation`; d2: `Google Cloud`, `AWS`), `Specify request context` (`/context`), `Domains and IP addresses` (`/ips`)
    - [HDG d1] `Make requests`: `Expand responses` (`/expand`; d2: `Use cases`), `Pagination` (`/pagination`), `Search objects` (`/search`), `Localize content` (`/localization`)
    - [HDG d1] `Testing and data`: `Metadata` (`/metadata`; d2: `Use cases`), `Test your application` (`/automated-testing`; d2: `Test webhook endpoints` -> `/automated-testing/webhooks`)
    - [HDG d1] `Error handling`: `Handle errors` (`/error-handling`; d2: `Advanced error handling` -> `/error-low-level`), `Error codes` (`/error-codes`)
  - **[SEC] `Events` (Webhooks) -> `https://docs.stripe.com/event-destinations/overview`** *(Note: visiting `https://docs.stripe.com/webhooks` renders the `Developer resources` sidebar with `Events` expanded and breadcrumbs `Home / Developer resources / Events`.)*
    - (d1) `How events work` -> `https://docs.stripe.com/events/how-events-work`
    - (d1) `Set up events` -> `https://docs.stripe.com/events/set-up-events`
      - (d2) `Set up and deploy a webhook` -> `https://docs.stripe.com/webhooks/quickstart`
      - (d2) `Send events to Amazon EventBridge` -> `https://docs.stripe.com/event-destinations/eventbridge`
      - (d2) `Send events to Azure Event Grid` -> `https://docs.stripe.com/event-destinations/eventgrid`
    - (d1) `Send events directly to your application` -> `https://docs.stripe.com/webhooks`
      - (d2) `Manage webhook endpoints` -> `https://docs.stripe.com/events/manage-webhook-endpoints`
      - (d2) `Webhook versioning` -> `https://docs.stripe.com/webhooks/versioning`
    - (d1) `Migrate to thin events` -> `https://docs.stripe.com/webhooks/migrate-snapshot-to-thin-events`
  - **[SEC] `Testing` -> `https://docs.stripe.com/testing/overview`** *(Note: `https://docs.stripe.com/testing/overview` is `Test your integration`, while `https://docs.stripe.com/testing` is the test card/value catalog `Testing` at d1.)*
    - (d1) `Testing` -> `https://docs.stripe.com/testing`
    - (d1) `Testing use cases` -> `https://docs.stripe.com/testing-use-cases`
    - (d1) `Sandboxes` -> `https://docs.stripe.com/sandboxes`
      - (d2) `Manage sandboxes` -> `https://docs.stripe.com/sandboxes/dashboard/manage`
      - (d2) `Manage API keys and access` -> `https://docs.stripe.com/sandboxes/dashboard/manage-access`
      - (d2) `Manage organization sandboxes` -> `https://docs.stripe.com/sandboxes/dashboard/organizations`
      - (d2) `Sandbox settings` -> `https://docs.stripe.com/sandboxes/dashboard/sandbox-settings`
      - (d2) `Create claimable sandboxes for your app-building platform's users` -> `https://docs.stripe.com/sandboxes/claimable-sandboxes`
    - (d1) `Test Apple Pay and Google Pay rendering` -> `https://docs.stripe.com/testing/wallets`
  - [SEC] `Stripe CLI` -> `https://docs.stripe.com/stripe-cli`
    - (d1) `Command reference` -> `https://docs.stripe.com/cli`
- [AREA] `Tools`
  - [SEC] `Stripe Dashboard` -> *(non-link parent)*: `Stripe Console` (`/dashboard/console`), `Web Dashboard` (`/dashboard/basics`), `Mobile Dashboard` (`/dashboard/mobile`), `Search in the Dashboard` (`/dashboard/search`)
  - [SEC] `Stripe Projects` -> `/projects` (`Provider intake`, `Build templates`, `Use with AI agents`)
  - [SEC] `Provisioning` -> `/provisioning`
  - [SEC] `Workbench` -> `/workbench` (`How Workbench works`, `Use cases`, `Manage event destinations`, `Health alerts and insights`, `Shell and API Explorer`)
  - [SEC] `Developers Dashboard` -> `/development/dashboard` (`View request logs`, `View events`, `Add a webhook endpoint`)
  - [SEC] `Stripe for Visual Studio Code` -> `/stripe-vscode`
  - [SEC] `Terraform` -> `/terraform` (`Install the Stripe Terraform provider`, `Supported resources`)
  - [SEC] `Stripe Discord server` -> `/discord`
- [AREA] `Features`
  - [SEC] `Workflows` -> `/workflows` (`How Workflows work`, `Set up workflows`, `Use cases`, `Custom actions`, `Loops`, `Triggers`)
  - [SEC] `Batch jobs` -> `/batch-api` (`Supported endpoints`, `Running a batch job`, `Best practices`)
  - [SEC] `Stripe health alerts` -> `/health-alerts`
  - [SEC] `File uploads` -> `/file-upload`
- [AREA] `AI tools`
  - [SEC] `Agent plugins` -> `/agents/plugin`
  - [SEC] `Model Context Protocol` -> `/mcp`
  - [SEC] `Agent skills` -> `/skills`
  - [SEC] `Stripe Directory` -> `/directory` (`Inspect transaction routes` -> `/directory/inspect`)
- [AREA] `Extend Stripe`
  - [SEC] `Overview` -> `/extensibility` (d1: `POS and PMS partner integration` -> d2: `Terminal integration guide for POS and PMS partners` -> `/extensibility/terminal-for-pos-partners`)
  - [SEC] `Build Stripe apps` -> `/stripe-apps` *(44 visible sub-items at d1–d3; not expanded further in this capture)*
  - [SEC] `Use apps from Stripe` -> `/use-stripe-apps` *(22 visible sub-items at d1–d3; not expanded further in this capture)*
  - [SEC] `Build extensions` -> `/extensions/how-extensions-work` (`Manage extension lifecycle`, `Build a prorations extension with a script`, `Build a custom action with a script`, `Build a custom action with a remote function`, `Extension points` [5 d2 items], `Scripts` [4 d2 items], `Custom actions` [1 d2 item])
  - [SEC] `Custom objects` -> `/custom-objects` (`11` d1 items: `How custom objects work`, `Custom objects use cases`, `Get started with custom objects`, `Define custom objects`, `Create and manage records`, `Search records`, `Version your custom objects`, `React to custom object events`, `Use custom objects with Stripe Apps and Workflows`, `Manage custom objects in the Dashboard`, `Limits and limitations`)
- [AREA] `Security and privacy`
  - [SEC] `Security` -> `/security` (`Integration guide`, `Python library PGP key`, `Security logs and alerts` -> d2: `Get started`)
  - [SEC] `Activity logs` -> `/activity-logs`
  - [SEC] `Stripebot web crawler` -> `/stripebot-crawler`
  - [SEC] `Privacy` -> *(non-link parent)* (`Handling customer deletion requests` -> `/privacy/deletion-requests`, `Redact personal data` -> `/privacy/redaction` -> d2: `Redaction job example`)
- [AREA] `Partners`
  - [SEC] `Partner ecosystem` -> `/partners` (`Services`, `SaaS platforms`, `Apps`, `Payment methods`)
  - [SEC] `Partner certification` -> `/partners/training-and-certification`

#### Area C: Payments (`https://docs.stripe.com/payments` — 753 visible items, max depth d4), including Area D (Checkout) & Area E (Elements)
Auto-injected top item: `Overview` -> `https://docs.stripe.com/payments`
- [AREA] *(unheaded)*
  - [SEC] `Accept a payment` -> `https://docs.stripe.com/payments/accept-a-payment`
- [AREA] `Online payments`
  - [SEC] `Overview` -> `https://docs.stripe.com/payments/online-payments`
  - [SEC] `Find your use case` -> `https://docs.stripe.com/payments/use-cases/get-started`
  - [SEC] `Use Payment Links` -> `https://docs.stripe.com/payment-links`
    - (d1) `Create a payment link` -> `/payment-links/create`
    - (d1) `Share a payment link` -> `/payment-links/share`
    - (d1) `Track a payment link` -> `/payment-links/url-parameters`
    - (d1) `Create a buy button` -> `/payment-links/buy-button`
    - (d1) `Customize checkout for payment links` -> `/payment-links/customize`
    - (d1) `Charge for shipping` -> `/payments/no-code/charge-shipping`
    - (d1) `Promotion codes, optional items, and upsells` -> `/payment-links/promotions`
    - (d1) `After you receive payment from a payment link` -> `/payment-links/post-payment`
  - **[SEC] Area D — Checkout: `Build a payments page` -> `https://docs.stripe.com/payments/checkout` (81 visible items, max depth d3 — full verbatim)**
    - (d1) `Get started` -> *(non-link parent)*
      - (d2) `Create a Stripe-hosted checkout page` -> `/checkout/quickstart`
      - (d2) `Embed a full payment page on your site` -> `/checkout/embedded/quickstart`
      - (d2) `Build an integration with an embedded form` -> `/checkout/form/quickstart`
      - (d2) `Build a checkout page with Elements` -> `/payments/quickstart`
        - (d3) `Build a payment page with multiple Elements` -> `/payments/elements/build-a-payment-page`
        - (d3) `Accept one-click payments with the Express Checkout Element` -> `/payments/checkout/express-checkout-element`
        - (d3) `Migrate to the Express Checkout Element` -> `/payments/checkout/express-checkout-element/migration`
    - (d1) `How Checkout works` -> `/payments/checkout/how-checkout-works`
    - (d1) `Checkout studio` -> `/payments/checkout-studio` (`How Checkout studio works` -> `/payments/checkout-studio/how-it-works`, `Track analytics` -> `/payments/checkout-studio/analytics`)
    - (d1) `Customize look and feel` -> `/payments/checkout/customization` (`Customize the appearance` -> `/payments/checkout/customization/appearance`, `Customize card brands` -> `/payments/checkout/customization/card-brands`, `Add product images` -> `/payments/checkout/customization/product-images`)
    - (d1) `Collect additional information` -> `/payments/checkout/collect-additional-info` (`Collect physical addresses` -> `/payments/collect-addresses`, `Charge for shipping` -> `/payments/during-payment/charge-shipping`, `Collect phone numbers` -> `/payments/checkout/phone-numbers`, `Collect customer names` -> `/payments/checkout/name-collection`, `Collect consent for promotional emails` -> `/payments/checkout/promotional-emails-consent` -> d3: `Compliant promotional emails` -> `/payments/checkout/compliant-promotional-emails`)
    - (d1) `Collect taxes` -> `/payments/checkout/taxes` (`Use manual tax rates` -> `/payments/checkout/use-manual-tax-rates`, `Collect tax IDs with the Tax ID Element` -> `/payments/checkout/tax-id-element`)
    - (d1) `Collect surcharges` -> `/payments/checkout/surcharge/automatic-surcharge`
    - (d1) `Let donors cover processing fees` -> `/payments/checkout/fee-coverage`
    - (d1) `Dynamically update checkout` -> `/payments/checkout/dynamic-updates` (`Dynamically customize shipping options` -> `/payments/checkout/custom-shipping-options`, `Dynamically update line items` -> `/payments/checkout/dynamically-update-line-items`, `Dynamically update payment amounts with Elements` -> `/payments/checkout/dynamically-update-amounts`, `Dynamically update trial durations with Elements` -> `/payments/advanced/dynamically-update-trials`, `Dynamically update discounts with Elements` -> `/payments/advanced/dynamically-update-discounts`, `Update the customer during checkout with Elements` -> `/payments/checkout/update-customer`)
    - (d1) `Extend checkout with custom components` -> `/payments/checkout/custom-components`
    - (d1) `Sell prepaid usage credits with Metronome` -> `/payments/checkout/metronome-credit-purchases`
    - (d1) `Manage your product catalog` -> `/payments/checkout/product-catalog` (`Manage limited inventory` -> `/payments/checkout/managing-limited-inventory`, `Make line item quantities adjustable` -> `/payments/checkout/adjustable-quantity`, `Let customers decide what to pay` -> `/payments/checkout/pay-what-you-want`)
    - (d1) `Subscriptions` -> `/payments/subscriptions` (`Build a subscriptions integration` -> `/payments/checkout/build-subscriptions`, `Use Trial Offers with Checkout` -> `/payments/checkout/trial-offers`, `Configure free trials for Checkout` -> `/payments/checkout/free-trials`, `Limit customers to one subscription` -> `/payments/checkout/limit-subscriptions`, `Set billing cycle date` -> `/payments/checkout/billing-cycle`)
    - (d1) `Manage payment methods` -> `/payments/checkout/payment-methods` (`Migrate payment methods to the Dashboard` -> `/payments/dashboard-payment-methods`, `Add custom payment methods with Elements` -> `/payments/checkout/custom-payment-methods`)
    - (d1) `Let customers pay in their local currency` -> `/payments/checkout/localize-prices` (`Adaptive Pricing` -> `/payments/checkout/localize-prices/adaptive-pricing`, `Manual currency prices with Elements` -> `/payments/custom/localize-prices/manual-currency-prices`, `Currency Selector Element` -> `/elements/currency-selector-element`)
    - (d1) `Add discounts, upsells, and optional items` -> `/payments/checkout/promotions` (`Add discounts` -> `/payments/checkout/discounts`, `Redeem credits with Elements` -> `/payments/advanced/credits`, `Configure subscription upsells` -> `/payments/checkout/upsells`, `Configure optional items` -> `/payments/checkout/optional-items`, `Let customers complete orders for free` -> `/payments/checkout/no-cost-orders`, `Display yearly prices in monthly terms` -> `/payments/checkout/yearly-price-display`)
    - (d1) `Set up future payments` -> `/payments/checkout/save-and-reuse`
    - (d1) `Save payment details during payment` -> `/payments/checkout/save-during-payment` (`Guest customers` -> `/payments/checkout/guest-customers`, `Save and retrieve customer payment methods with Elements` -> `/payments/checkout/save-customer-payment-methods`)
    - (d1) `Manually approve payments on your server` -> `/payments/custom/manual-approval`
    - (d1) `Accept off-session payments` -> `/payments/off-session-payments` (`How off-session payments work` -> `/payments/off-session-payments/integrate-with-off-session-payments`, `Smart retries on off-session payments` -> `/payments/off-session-payments/smart-retries`, `Route off-session payments with Orchestration` -> `/payments/off-session-payments/orchestration`)
    - (d1) `Migrate from older APIs` -> *(non-link parent)* (`Migrate from Payment Intents` -> `/payments/off-session-payments/migrate-from-payment-intents`)
    - (d1) `After the payment` -> `/payments/checkout/after-the-payment` (`Fulfill orders` -> `/checkout/fulfillment`, `Customize redirect behavior` -> `/payments/checkout/custom-success-page`, `Recover abandoned carts` -> `/payments/checkout/abandoned-carts`, `Analyze conversion funnel` -> `/payments/checkout/analyze-conversion-funnel`, `Track analytics events in Embedded Checkout` -> `/payments/checkout/embedded-analytics`)
    - (d1) `Migrate to the Payment Element with Checkout Sessions` -> `/payments/payment-element/migration-ewcs` (`Elements with Checkout Sessions API beta changelog` -> `/checkout/elements-with-checkout-sessions-api/changelog`)
  - [SEC] `Build an in-app integration` -> `/payments/mobile` (`Quickstart`, `Payment Sheet` [7 d2], `Payment Element` [5 d2], `Address Element` [1 d2], `Payment Method Messaging Element` [1 d2], `Link out for in-app purchases` [4 d2], `Manage payment methods in settings`, `Migrate to Confirmation Tokens`, `US and Canadian cards` [2 d2])
  - [SEC] `Use Managed Payments` -> `/payments/managed-payments` (`Eligibility`, `Tax compliance`, `How Managed Payments works`, `Changelog`, [HDG d1] `Get started`: `Build a Checkout integration with Managed Payments`, `Update a Checkout integration`, `Mobile app payments`, `Use payment links with Managed Payments`)
  - [SEC] `Recurring payments` -> `/recurring-payments`
  - [SEC] `Migrate legacy integrations` -> `/payments/migrations`
- [AREA] `In-person payments`
  - [SEC] `Overview` -> `/terminal`
  - [SEC] `How Terminal works` -> `/terminal/overview`
  - [SEC] `Availability` -> `/terminal/payments/collect-card-payment/supported-card-brands`
  - [SEC] `Readers` -> `/terminal/payments/setup-reader` (`11` hardware items: `Mobile readers`, `Smart readers`, `Stripe Reader T600`, `Stripe Reader S700/S710`, `BBPOS WisePOS E`, `Stripe Reader M2`, `BBPOS Chipper 2X BT`, `BBPOS WisePad 3`, `Tap to Pay`, `Verifone` [5 models+accessories], `Product sheets`; [HDG d1] `Manage readers`: `Order, return, replace readers`, `Register readers`, `Manage locations and zones`, `Configure readers` [8 d2], `Monitor readers`, `Organization deployments`)
  - [SEC] `Ready-made apps` -> `/terminal/payments/ready-made-apps` (`Get started`, `Customization`, `Use standalone mode with Connect`)
  - [SEC] `Custom integration` -> `/terminal/designing-integration` (`Quickstart`, `Example applications`, `Testing`, [HDG d1] `Terminal setup` [3], [HDG d1] `Accepting a payment` [8], [HDG d1] `During checkout` [3], [HDG d1] `After checkout` [3], [HDG d1] `Customize checkout` [5], [HDG d1] `References` [4])
- [AREA] `Payment methods`
  - [SEC] `Add payment methods` -> `/payments/payment-methods/overview`
    - (d1) `Payment method integration options` -> `/payments/payment-methods/integration-options`
    - (d1) `Manage default payment methods in the Dashboard` -> `/upgrades/manage-payment-methods`
    - [HDG d1] `Payment method types` — `15` d1 categories (with per-method d2–d4 subtrees, e.g., `Accept a payment`, `Save payment details`, `Set up future payments`): `Cards` (`/payments/cards`), `Pay with Stripe balance` (`/payments/pay-with-balance`), `Stablecoin payments` (`/payments/stablecoin-payments`), `Bank debits` (`/payments/bank-debits`), `Bank redirects` (`/payments/bank-redirects`), `Bank transfers` (`/payments/bank-transfers`), `Meal vouchers` *(non-link)*, `Credit transfers (Sources)` (`/payments/sources/credit-transfers`), `Buy now, pay later` (`/payments/buy-now-pay-later`), `Real-time payments` (`/payments/real-time`), `Vouchers` (`/payments/vouchers`), `Wallets` (`/payments/wallets`), `Gift cards` (`/payments/gift-cards`), `Special regional requirements` (`/payments/local-markets`), `Custom payment methods` (`/payments/payment-methods/custom-payment-methods`)
  - [SEC] `Manage payment methods` -> `/payments/payment-methods/payment-method-support` (`Payment method support for platforms and marketplaces`, `Register payment method domains`, [HDG d1] `Dynamic payment methods`: `Dynamic payment methods`, `A/B testing payment methods`, `Payment method rules`, `Payment method configurations`)
  - [SEC] `Faster checkout with Link` -> `/payments/link` (`Link Payment Methods` [5 d2], [HDG d1] `At a glance` [4 d1 + 5 d2], [HDG d1] `Integration guides` [3 d1])
- [AREA] `Payment operations`
  - [SEC] `Analytics` -> `/payments/analytics` (`Acceptance`, `Authentication`, `Disputes analytics`, `Payment methods`, `Payments optimization` -> d2: `Set up an A/B test`, `Recommendations`)
  - [SEC] `Balances and settlement time` -> `/payments/balances`
  - [SEC] `Compliance and security` -> *(non-link parent)* (`3D Secure authentication` -> `/payments/3d-secure` [6 d2 + 1 d3], `Electronic Commerce Indicator` -> `/payments/electronic-commerce-indicator`, `SCA readiness` -> `/strong-customer-authentication`, `India recurring payments` -> `/india-recurring-payments`)
  - [SEC] `Currencies` -> `/currencies` (`Localize prices` [3 d2], `Settle in additional currencies`)
  - [SEC] `Declines` -> `/declines` (`Card declines`, `Stripe decline codes`, `Network decline codes`)
  - [SEC] `Disputes` -> `/disputes` (`How disputes work`, [HDG d1] `Handle disputes` [5 d1 + 10 d2], [HDG d1] `Analyze disputes` [2 d1], [HDG d1] `Prevent disputes` [2 d1])
  - [SEC] `Payouts` -> `/payouts` (`Payout reconciliation`, `Payout trace IDs`, `Payout statement descriptors`, `Multi-currency settlement`, `Next-day settlement`, `Instant Payouts` [2 d2], `Customized start of day`, `Minimum balances for automatic payouts`)
  - [SEC] `Receipts` -> `/receipts`
  - [SEC] `Refunds and cancellations` -> `/refunds`
- [AREA] `Advanced integrations`
  - **[SEC] Area E — Elements: `Elements with Payment Intents` -> `https://docs.stripe.com/payments/advanced` (36 visible items, max depth d3 — full verbatim)** *(Note: `https://docs.stripe.com/elements` redirects to `https://docs.stripe.com/payments/elements`, which sits at d1 below as `Stripe Elements` and opens this exact sidebar.)*
    - (d1) `Quickstart` -> `/payments/quickstart-payment-intents`
    - (d1) `Stripe Elements` -> `https://docs.stripe.com/payments/elements`
      - (d2) `Payment Element` -> `/payments/payment-element`
        - (d3) `Payment Element best practices` -> `/payments/payment-element/best-practices`
        - (d3) `Card Element comparison` -> `/payments/payment-card-element-comparison`
        - (d3) `Migrate to the Payment Element with Payment Intents` -> `/payments/payment-element/migration`
        - (d3) `Migrate to Confirmation Tokens` -> `/payments/payment-element/migration-ct`
      - (d2) `Express Checkout Element` -> `/elements/express-checkout-element`
        - (d3) `Accept a payment with the Express Checkout Element` -> `/elements/express-checkout-element/accept-a-payment`
        - (d3) `Migrate to the Express Checkout Element` -> `/elements/express-checkout-element/migration`
      - (d2) `Address Element` -> `/elements/address-element`
      - (d2) `Contact Details Element` -> `/payments/elements/contact-details-element`
      - (d2) `Payment Method Messaging Element` -> `/elements/payment-method-messaging`
      - (d2) `Tax ID Element` -> `/elements/tax-id-element`
    - (d1) `Compare Checkout Sessions and PaymentIntents` -> `/payments/checkout-sessions-and-payment-intents-comparison`
    - (d1) `Design an advanced integration` -> `/payments/payment-element/design-an-integration`
    - (d1) `Customize look and feel` -> `/elements/appearance-api`
    - (d1) `Manage payment methods` -> `/payments/advanced/payment-methods/manage` (`Add custom payment methods` -> `/payments/payment-element/custom-payment-methods`, `Customize payment methods` -> `/payments/customize-payment-methods`, `Migrate payment methods to the Dashboard` -> `/payments/advanced/dashboard-payment-methods`)
    - (d1) `Collect additional information` -> `/payments/advanced/collect-additional-info` (`Collect physical addresses and phone numbers` -> `/payments/advanced/collect-addresses`, `Customize billing details collection` -> `/payments/payment-element/control-billing-details-collection`, `Charge for shipping` -> `/payments/advanced/charge-shipping`)
    - (d1) `Build a subscriptions integration` -> `/payments/advanced/build-subscriptions`
    - (d1) `Dynamic updates` -> `/payments/advanced/dynamic-updates` (`Payment amounts` -> `/payments/advanced/dynamically-update-amounts`)
    - (d1) `Collect taxes on your payments` -> `/payments/advanced/tax`
    - (d1) `Let customers pay in their local currency` -> `/payments/custom/localize-prices` (`FX Quotes API` -> `/payments/custom/localize-prices/fx-quotes-api`)
    - (d1) `Save and retrieve customer payment methods` -> `/payments/save-customer-payment-methods` (`Save a payment method while charging it` -> `/payments/advanced/save-during-payment`, `Save a payment method without charging it` -> `/payments/save-and-reuse`)
    - (d1) `Authorize and capture a payment separately` -> `/payments/place-a-hold-on-a-payment-method`
  - [SEC] `Custom payment flows` -> `/payments/more-payment-scenarios` (`Payments for existing customers`, `Build a two-step checkout flow`, `Collect surcharges`, `Collect payment details before creating an Intent`, `Create a PaymentIntent before collecting payment details`, `Finalize payments on the server`, `Take mail orders and telephone orders (MOTO)`, `US and Canadian cards` [2 d2], `Forward card details to third-party API endpoints` [2 d2], `Payments line items` [1 d2], `Industry metadata`)
  - [SEC] `Flexible acquiring` -> `/payments/flexible-payments` (`Capture a payment multiple times`, `Capture more than the authorized amount on a payment`, `Place an extended hold on an online card payment`, `Increment an authorization`, `Partially authorize a payment`, `Migrate from beta`)
  - [SEC] `Multiprocessor orchestration` -> `/payments/orchestration` (`Route payments to multiple processors`, `Manage rules`, `Cross-processor retries`, `Feature support`, `Set up wallet payments`)
- [AREA] `Beyond payments`
  - [SEC] `Incorporate your company` -> `/atlas` ([HDG d1] `Form your company` [10], [HDG d1] `Post-formation resources` [4])
  - [SEC] `Agentic commerce` -> `/agentic-commerce` (`Build an agent` [3 d2 + 3 d3], `Sell to agents` [3 d2 + 7 d3 + 4 d4], `Concepts and references` [4 d2 + 2 d3])
  - [SEC] `Financial Connections` -> `/financial-connections` ([HDG d1] `Get started` [5], `Collect accounts for data` [5], `Access account data` [4], `For agents` [1], `Manage accounts` [5 + d2/d3])
  - [SEC] `Climate` -> `/climate` (`Commitments`, `Orders` [5 d2])

#### Area F: Billing — Subscriptions + Invoicing (Topic `Revenue`: `https://docs.stripe.com/revenue`, `/billing`, `/invoicing`, `/subscriptions` — 316 visible items, max depth d3)
Auto-injected top item: `Overview` -> `https://docs.stripe.com/revenue` *(Note: `Basic usage-based billing` `/billing/subscriptions/usage-based` is in JSON with `hiddenFromNav: true` and excluded from the live sidebar.)*
- [AREA] `Billing`
  - [SEC] `Overview` -> `https://docs.stripe.com/billing`
  - [SEC] `How the Billing APIs work` -> `https://docs.stripe.com/billing/billing-apis`
  - [SEC] `Customers` -> `https://docs.stripe.com/billing/customer`
  - **[SEC] `Invoicing` -> `https://docs.stripe.com/invoicing` (52 visible items, max depth d2 — full verbatim)**
    - (d1) `How Invoicing works` -> `/invoicing/overview`
    - (d1) `API quickstart` -> `/invoicing/integration/quickstart`
    - (d1) `Integrate with the API` -> `/invoicing/integration`
    - (d1) `Invoicing without code` -> `/invoicing/no-code-guide` (`Use the Dashboard` -> `/invoicing/dashboard`, `Invoicing Lite` -> `/invoicing/lite`, `Manage invoices` -> `/invoicing/dashboard/manage-invoices`, `Issue credit notes` -> `/invoicing/dashboard/credit-notes`)
    - [HDG d1] `Invoice lifecycle`
      - (d1) `Preview invoices` -> `/invoicing/preview`
      - (d1) `Edit finalized invoices` -> `/invoicing/invoice-edits`
      - (d1) `Schedule invoice finalization` -> `/invoicing/scheduled-finalization`
      - (d1) `Status transitions and finalization` -> `/invoicing/integration/workflow-transitions`
      - (d1) `Send customer emails` -> `/invoicing/send-email`
      - (d1) `Generate credit notes` -> `/invoicing/integration/programmatic-credit-notes`
      - (d1) `Test your invoicing integration` -> `/invoicing/integration/testing`
    - [HDG d1] `Invoice customers`
      - (d1) `Customers` -> `/invoicing/customer`
      - (d1) `Customer invoice balance` -> `/billing/customer/balance`
      - (d1) `Customer credit balance` -> `/invoicing/customer/balance`
      - (d1) `Customer tax IDs` -> `/invoicing/customer/tax-ids`
    - [HDG d1] `Invoice payments`
      - (d1) `Hosted invoice page` -> `/invoicing/hosted-invoice-page` (`Scheduled payments` -> `/invoicing/hosted-invoice-page/scheduled-payments`)
      - (d1) `Create invoice payment plans` -> `/invoicing/payment-plans`
      - (d1) `Accept partial payments` -> `/invoicing/partial-payments`
      - (d1) `Payment application` -> `/invoicing/apply-payments`
      - (d1) `Payment methods for invoices` -> `/invoicing/payment-methods` (`ACH Direct Debit` -> `/invoicing/ach-direct-debit`, `Bank transfer` -> `/invoicing/bank-transfer`)
      - (d1) `Automated collections` -> `/invoicing/automated-collections` (`Automatic invoice advancement` -> `/invoicing/integration/automatic-advancement-collection`, `Automatic reconciliation` -> `/invoicing/automatic-reconciliation`, `Automatic collection` -> `/invoicing/automatic-collection`, `Automatic charging` -> `/invoicing/automatic-charging`)
    - [HDG d1] `Invoice customization`
      - (d1) `Customize invoices` -> `/invoicing/customize`
      - (d1) `Invoice rendering templates` -> `/invoicing/invoice-rendering-template`
      - (d1) `Group invoice line items` -> `/invoicing/group-line-items`
      - (d1) `Summarize line items` -> `/invoicing/line-item-grouping`
    - [HDG d1] `Global invoicing`
      - (d1) `Best practices` -> `/invoicing/global-invoices`
      - (d1) `E-invoicing` -> `/invoicing/e-invoicing`
      - (d1) `Multi-currency customers` -> `/invoicing/multi-currency-customers`
    - [HDG d1] `Other invoicing features`
      - (d1) `Products and prices` -> `/invoicing/products-prices`
      - (d1) `Manage bulk invoice line items` -> `/invoicing/bulk-update-line-item`
      - (d1) `Taxes` -> `/invoicing/taxes` (`Account tax IDs` -> `/invoicing/taxes/account-tax-ids`, `Tax rates and IDs` -> `/invoicing/taxes/tax-rates`, `Manual tax amounts` -> `/invoicing/taxes/manual-tax-amounts`)
  - [SEC] `Quotes` -> `https://docs.stripe.com/quotes` (`Create a quote` -> `/quotes/create`, `Renegotiate a quote` -> `/quotes/clone`)
  - **[SEC] `Subscriptions` -> `https://docs.stripe.com/subscriptions` (78 visible items, max depth d2 — full verbatim)**
    - (d1) `How subscriptions work` -> `/billing/subscriptions/overview`
    - [HDG d1] `Get started`
      - (d1) `Quickstart` -> `/billing/quickstart`
      - (d1) `Design an integration` -> `/billing/subscriptions/design-an-integration`
      - (d1) `Build an integration` -> `/billing/subscriptions/build-subscriptions` (`Recurring pricing models` -> `/products-prices/pricing-models`, `Set up flat rate pricing` -> `/subscriptions/pricing-models/flat-rate-pricing`, `Set up per-seat pricing` -> `/subscriptions/pricing-models/per-seat-pricing`, `Set up tiered pricing` -> `/subscriptions/pricing-models/tiered-pricing`, `Billing for a multi-entity business` -> `/billing/multi-entity-business`)
      - (d1) `Embed a pricing table` -> `/payments/checkout/pricing-table`
      - (d1) `Collect a payment method with no initial payment` -> `/billing/subscriptions/deferred-payment`
      - (d1) `Migrate subscriptions to Stripe` -> `/billing/subscriptions/migrate-subscriptions` (`Migrate subscriptions using a toolkit` -> `/billing/subscriptions/import-subscriptions-toolkit`, `Migrate subscriptions using Stripe APIs` -> `/billing/subscriptions/import-subscriptions`)
      - (d1) `Configure subscription events` -> `/billing/subscriptions/webhooks`
    - [HDG d1] `Manage subscriptions`
      - (d1) `Reduce subscription fraud and nonpayment risk` -> `/billing/subscriptions/manage-fraud`
      - (d1) `Set billing cycles` -> `/billing/subscriptions/billing-cycle`
      - (d1) `Configure trial offers` -> `/billing/subscriptions/trials` (`Compare trial offers and free trial periods` -> `/billing/subscriptions/trials/compare`, `Use free trial periods` -> `/billing/subscriptions/trials/free-trials`, `Manage compliance requirements for trials and promotions` -> `/billing/subscriptions/trials/manage-trial-compliance`)
      - (d1) `Enable billing mode` -> `/billing/subscriptions/billing-mode` (`Compare classic and flexible billing mode` -> `/billing/subscriptions/billing-mode/compare`)
      - (d1) `Use mixed interval subscriptions` -> `/billing/subscriptions/mixed-interval`
      - (d1) `Apply coupons` -> `/billing/subscriptions/coupons` (`Service period coupons` -> `/billing/subscriptions/service-period-coupons`)
      - (d1) `Entitlements` -> `/billing/entitlements`
      - (d1) `Modify subscriptions` -> `/billing/subscriptions/change` (`Change prices` -> `/billing/subscriptions/change-price`, `Manage prorations` -> `/billing/subscriptions/prorations`, `Manage pending updates` -> `/billing/subscriptions/pending-updates`)
      - (d1) `Cancel subscriptions` -> `/billing/subscriptions/cancel`
      - (d1) `Pause subscriptions` -> `/billing/subscriptions/pause` (`Pause and resume on a schedule` -> `/billing/subscriptions/pause/schedules`)
      - (d1) `Bill customers in advance` -> `/billing/subscriptions/prebilling`
      - (d1) `Manage subscriptions on iOS` -> `/billing/subscriptions/manage-ios`
    - [HDG d1] `Invoice and collect payments`
      - (d1) `Subscription invoices` -> `/billing/invoices/subscription`
      - (d1) `Configure collection methods` -> `/billing/collection-method`
      - (d1) `Defer credit prorations` -> `/billing/subscriptions/credit-proration-deferral`
      - (d1) `Set payment method types per subscription` -> `/billing/subscriptions/payment-methods-setting` (`20` d2 payment method pages: `ACH Direct Debit`, `Amazon Pay`, `Bacs Direct Debit in the UK`, `Bank transfer`, `BECS Direct Debit in Australia`, `Cash App Pay`, `Klarna`, `PayPal`, `PayTo`, `Pix`, `Revolut Pay`, `Korean Cards`, `Kakao Pay`, `Naver Pay`, `Pre-authorized debit in Canada`, `Satispay`, `SEPA Direct Debit in the EU`, `Stablecoins`, `TWINT`, `iDEAL with SEPA Direct Debit`)
      - (d1) `Pause payment collection` -> `/billing/subscriptions/pause-payment`
      - (d1) `Integrate with third-party payment processing` -> `/billing/subscriptions/third-party-payment-processing`
    - [HDG d1] `Calculate and collect taxes`
      - (d1) `Collect taxes on subscriptions` -> `/billing/taxes/collect-taxes`
      - (d1) `Customer tax IDs` -> `/billing/customer/tax-ids`
      - (d1) `Migrate subscriptions to Stripe Tax` -> `/billing/taxes/migration`
    - [HDG d1] `Sales-led billing`
      - (d1) `Contracts` -> `/billing/contracts` (`Collect payments automatically` -> `/billing/contracts/automatic-collection`)
      - (d1) `Subscription schedules` -> `/billing/subscriptions/subscription-schedules` (`Use cases` -> `/billing/subscriptions/subscription-schedules/use-cases`)
      - (d1) `Backdate subscriptions` -> `/billing/subscriptions/backdating`
      - (d1) `Analytics` -> `/billing/subscriptions/analytics` (`Benchmarking` -> `/billing/subscriptions/analytics/benchmarking`)
  - [SEC] `Usage-based billing` -> `/billing/usage-based` (`How Metronome works with Stripe`, `7` external `docs.metronome.com` links, `Bill for LLM tokens` -> d2: `Tokens and pricing`)
  - [SEC] `Test your Billing integration` -> `/billing/testing` (`Testing best practices`, `Test clocks and advanced usage`)
  - [SEC] `Automations` -> `/billing/automations`
  - [SEC] `Scripts` -> `/billing/scripts` (`Stripe-authored scripts` [4 d2], `Author your own scripts` [3 d2], `Configure a script in the Dashboard`)
- [AREA] `Customer management`
  - [SEC] `Customer portal` -> `/customer-management` (`Set up without writing code`, `Set up with the API` -> d2: `Deep links and flows`, `Configure the customer portal`, `Allow customers to cancel subscriptions`, `Allow customers to pause subscriptions`)
  - [SEC] `Retention` -> `/billing/retention/rules` (`Measure retention performance`, `Migrate from Managed Operations`)
  - [SEC] `Revenue recovery` -> `/billing/revenue-recovery` (`Automate payment retries`, `Pause subscriptions after payment failure`, `Smart Retries Signal`, `Automate customer emails`, `Recovery analytics`)
- [AREA] `Tax`
  - [SEC] `Overview` -> `/tax`
  - [SEC] `Use Stripe Tax` -> `/tax/how-tax-works` (`Set up Stripe Tax` [1 d2], `Set up collection` [10 d2 + 2 d3], `Testing`, `Find your payment type` [6 d2 + 12 d3], `Find your business type` [5 d2 + 4 d3], `Supported countries` [7 d2 + 7 d3], `Pricing` -> `https://stripe.com/tax/pricing`)
  - [SEC] `Tax rates` -> `/tax/tax-rates`
  - [SEC] `Manage compliance` -> `/tax/monitoring` (`Register` [4 d2], `File and remit` [4 d2], `Import transactions`, `Reporting` [3 d2])
- [AREA] `Accounting`
  - [SEC] `Overview` -> `/revenue-recognition`
  - [SEC] `How Revenue Recognition works` -> `/revenue-recognition/methodology` (`Subscriptions and invoicing`, `Refunds and disputes`, `Bank transfers`)
  - [SEC] `Get started` -> `/revenue-recognition/get-started` (`8` d1 + `3` d2)
  - [SEC] `Import data to Stripe` -> `/revenue-recognition/data-import` (`5` d1)
  - [SEC] `Reports` -> `/revenue-recognition/reports` (`14` d1)
  - [SEC] `Examples` -> `/revenue-recognition/examples` (`7` d1)
  - [SEC] `Revenue Recognition for platforms` -> `/revenue-recognition/connect` (`3` d1)

#### Area G: Connect (Topic `Embedded finance`: `https://docs.stripe.com/connect` — 476 visible items, max depth d5)
Auto-injected top item: `Overview` -> `https://docs.stripe.com/connect`
- [AREA] `Stripe Connect`
  - [SEC] `How Connect works` -> `https://docs.stripe.com/connect/how-connect-works`
  - [SEC] `Get started with Connect` -> *(non-link parent)*
    - (d1) `Connect and the Accounts v2 API` -> `/connect/accounts-v2`
    - (d1) `SaaS platforms and marketplaces` -> `/connect/saas-platforms-and-marketplaces`
    - (d1) `Risk management with Connect` -> `/connect/risk-management` (`Settlement reserves`, `Managed Risk`, `Create connected accounts with Managed Risk`, `API-based Managed Risk`, `Best practices`, `Pause payments and payouts on accounts`)
    - (d1) `Identify and configure the merchant of record` -> `/connect/merchant-of-record`
    - (d1) `Migrate to account controller properties` -> `/connect/migrate-to-controller-properties`
    - (d1) `Compare SaaS platform configurations for Accounts v1 and Accounts v2` -> `/connect/accounts-v2/saas-platform-payments-billing`
    - (d1) `Upcoming requirements updates` -> `/connect/upcoming-requirements-updates`
  - [SEC] `Design your integration` -> `https://docs.stripe.com/connect/interactive-platform-guide`
    - (d1) `SaaS platform` -> `/connect/saas` (d2: `Quickstart`, `Essential tasks` -> `9` d3 tasks: `Create a connected account`, `Set up Dashboard access`, `Onboard a connected account`, `Accept a payment`, `Collect platform fees`, `Charge service fees`, `Pay out to connected accounts`, `Handle refunds and disputes`, `Enable in-context shopping on AI agents`)
    - (d1) `Marketplace` -> `/connect/marketplace` (d2: `Quickstart`, `Essential tasks` -> `9` d3 tasks + `2` d4: `Use destination charges`, `Use separate charges and transfers`)
    - (d1) `Example integrations` -> *(non-link)* (d2: `Build a fully embedded Connect integration` [3 d3], `Charge SaaS fees to connected accounts`, `Legacy integrations` [3 d3])
  - [SEC] `Integration fundamentals` -> *(non-link parent)*
    - (d1) `Make API calls for connected accounts` -> `/connect/authentication`
    - (d1) `Integration recommendations` -> `/connect/integration-recommendations`
    - (d1) `Migrate to a supported configuration` -> `/connect/configuration-migration-guide`
    - (d1) `Configure the behavior of connected accounts` -> `/connect/accounts-v2/connected-account-configuration`
    - (d1) `Use the Accounts v2 API in your existing integration` -> `/connect/accounts-v2/migrate-integration`
    - (d1) `Listen for updates` -> `/connect/webhooks`
    - (d1) `Testing` -> `/connect/testing`
  - [SEC] `Capabilities and information requirements` -> `/connect/account-capabilities` (`Required verification information` [6 d2], `Additional verifications` [2 d2])
  - [SEC] `Configure account Dashboards` -> *(non-link parent)*
    - (d1) `Get started with Connect embedded components` -> `/connect/get-started-connect-embedded-components` (`Quickstart`)
    - (d1) `Customize Connect embedded components` -> `/connect/customize-connect-embedded-components` (`Appearance options`, `Support dark mode`)
    - (d1) `Supported Connect embedded components` -> `/connect/supported-embedded-components` *(uses 9 `[HDG d2]` sub-headings: `Onboarding and compliance` [4], `Payment management` [5], `Payout management` [5], `Capital` [1], `Tax` [5], `Terminal` [2], `Financial services` [5], `Reporting` [4], `Apps` [2])*
    - (d1) `Stripe Dashboard customization` -> `/connect/stripe-dashboard`
    - (d1) `Platform controls for Stripe Dashboard accounts` -> `/connect/platform-controls-for-stripe-dashboard-accounts`
    - (d1) `Express Dashboard` -> `/connect/express-dashboard` (`Integrate the Express Dashboard`, `Customize the Express Dashboard`, `Payments features`)
  - [SEC] `Onboard connected accounts` -> *(non-link parent)* (`Quickstart` -> `/connect/onboarding/quickstart`, `Choose your onboarding configuration` -> `/connect/onboarding` [4 d2], `Service agreement types` [1 d2], `Networked onboarding`, `Track account onboarding status`, `Migrate to Stripe`, `Legacy accounts` -> d2 `Connected account types` -> d3 `Standard`/`Express`/`Custom` -> d4 `Onboard Custom accounts` -> d5 `Stripe hosted onboarding for Custom accounts`)
  - [SEC] `Manage your Connect platform` -> *(non-link parent)* (`Understand your Connect business` [2 d2], `Grow your Connect business`, `Dashboard account management` [8 d2], `Remediation links`, `Platform pricing tools` [4 d2], `Cost passthrough` [2 d2], `Tax reporting for Connect platforms` [17 d2 + 18 d3])
- [AREA] `Payment processing`
  - [SEC] `Accept payments` -> *(non-link parent)* (`Charges in a Connect integration` -> `/connect/charges` [d2 `Direct charges` + 3 d3, `Destination charges`, `Separate charges and transfers` + 1 d3], `Set statement descriptors`, `Set MCCs`, `Handle multiple currencies` [3 d2], `Create payment links with Connect`, `Use Radar with Connect`, `Disputes on Connect`, `Create subscriptions`, `Create invoices`, `Manage payment methods` [2 d2], `Account balance` [4 d2])
  - [SEC] `Pay out to accounts` -> *(non-link parent)* (`Manage connected account payouts` -> `/connect/manage-connected-account-payouts`, `Manage payout accounts for connected accounts`, `Manage payout schedule`, `Manual payouts`, `Payout reversals`, `Payout statement descriptors`, `Instant Payouts`, `Multiprocessor payouts for marketplaces`, `Connect cross-border payouts` [1 d2], `Stablecoin payouts`, `Customized start of day`)
- [AREA] `Embedded financial products`
  - [SEC] `Treasury for platforms` -> `/treasury/connect` (`29` child nodes)
  - [SEC] `Issuing` -> `/issuing` (`71` child nodes)
  - [SEC] `Capital for platforms` -> `/capital/how-capital-for-platforms-works` (`How Capital affects your Connect integration`, `Set up Capital` [3 d2 + 4 d3], `Test and launch` [5 d2], `Operate your program` [5 d2], `Grow your program` [2 d2])
  - [SEC] `Managed support` -> `/managed-support`

---
### 3.2 API Reference Left Sidebar Verbatim Catalogue (`https://docs.stripe.com/api`)

Extracted from `window.__INITIAL_STATE__.navigation.products` on `https://docs.stripe.com/api` and cross-checked against SSR rendered DOM groups (`data-testid="docs-apiref-sidebar-navigation-group-*"`):
- **Scale**: **32 rendered groups**, **196 L2 items**, **935 L3 items**.
- **5 Unrendered Placeholder Groups in JSON**: `Provisioning`, `Extend`, `Signals`, `Data`, `Analytics` also exist in `window.__INITIAL_STATE__.navigation.products`, each containing `1` placeholder link to `https://docs.stripe.com/api` and **0 occurrences in SSR body HTML** (suppressed from the rendered `/api` sidebar).
- **Default Expansion States**:
  - **Always open (no chevron toggle)**: `About the API`
  - **Expanded by default (`aria-label="Dropdown open"`)** (10 groups): `Core Resources`, `Payment Methods`, `Products`, `Product Catalog`, `Agentic Commerce`, `Checkout`, `Payment Links`, `Billing`, `Capital`, `Connect`
  - **Collapsed by default (`aria-label="Dropdown closed"`)** (21 groups): `Money Management`, `Commerce`, `Reserves`, `Fraud`, `Issuing`, `Terminal`, `Treasury for Platforms`, `Payment Records`, `Account Evaluation`, `Entitlements`, `Sigma`, `Reporting`, `Financial Connections`, `Tax`, `Identity`, `Crypto`, `Climate`, `Tax Reporting`, `Forwarding`, `Privacy`, `Webhooks`
- **Active Resource Expansion & Resource Action Order**: Navigating to a resource (e.g., `/api/customers`) expands its L3 endpoints under that resource row (dynamic click toggles are client-side React handlers; runtime click interaction `NOT VERIFIED`). Every resource follows a strict fixed order, omitting unsupported verbs rather than rendering stubs: `Resource Overview` (`/api/<resource>`) -> `The <Resource> object` (+ nested sub-objects such as `The PaymentIntent LineItem object` or `The Billing Alert Notification object`) -> `Create` -> `Update` -> `Retrieve` -> `List` -> `Delete` -> Domain actions / `Search` -> `Test mode:` helpers -> (`v2` only) `<Resource> event types`.

#### Group 1: About the API [always-open (no toggle)]
- Introduction: `https://docs.stripe.com/api`
- Authentication: `https://docs.stripe.com/api/authentication`
- Errors: `https://docs.stripe.com/api/errors`
  - Handling errors: `https://docs.stripe.com/api/errors/handling`
- Expanding Responses: `https://docs.stripe.com/api/expanding_objects`
- Idempotent requests: `https://docs.stripe.com/api/idempotent_requests`
- Include-dependent response values (API v2): `https://docs.stripe.com/api/include_dependent_response_values`
- Metadata: `https://docs.stripe.com/api/metadata`
- Pagination: `https://docs.stripe.com/api/pagination`
  - Search: `https://docs.stripe.com/api/pagination/search`
  - Auto-pagination: `https://docs.stripe.com/api/pagination/auto`
- Request IDs: `https://docs.stripe.com/api/request_ids`
- Connected Accounts: `https://docs.stripe.com/api/connected-accounts`
- Versioning: `https://docs.stripe.com/api/versioning`
- Enums: `https://docs.stripe.com/api/enums`

#### Group 2: Core Resources [expanded by default]
- Accounts [v2]: `https://docs.stripe.com/api/v2/core/accounts`
  - The Account object: `https://docs.stripe.com/api/v2/core/accounts/object`
  - Create an account: `https://docs.stripe.com/api/v2/core/accounts/create`
  - Update an account: `https://docs.stripe.com/api/v2/core/accounts/update`
  - Retrieve an account: `https://docs.stripe.com/api/v2/core/accounts/retrieve`
  - List accounts: `https://docs.stripe.com/api/v2/core/accounts/list`
  - Close an account: `https://docs.stripe.com/api/v2/core/accounts/close`
  - Account event types: `https://docs.stripe.com/api/v2/core/accounts/event-types`
- Account Links [v2]: `https://docs.stripe.com/api/v2/core/account-links`
  - The Account Link object: `https://docs.stripe.com/api/v2/core/account-links/object`
  - Create an account link: `https://docs.stripe.com/api/v2/core/account-links/create`
- Account Tokens [v2]: `https://docs.stripe.com/api/v2/core/account-tokens`
  - The Account Token object: `https://docs.stripe.com/api/v2/core/account-tokens/object`
  - Create an account token: `https://docs.stripe.com/api/v2/core/account-tokens/create`
  - Retrieve an account token: `https://docs.stripe.com/api/v2/core/account-tokens/retrieve`
- US Bank Accounts [v2]: `https://docs.stripe.com/api/v2/core/vault/us-bank-accounts`
  - The US Bank Account object: `https://docs.stripe.com/api/v2/core/vault/us-bank-accounts/object`
  - Create a US Bank Account: `https://docs.stripe.com/api/v2/core/vault/us-bank-accounts/create`
  - Update a US Bank Account: `https://docs.stripe.com/api/v2/core/vault/us-bank-accounts/update`
  - Retrieve a US Bank Account: `https://docs.stripe.com/api/v2/core/vault/us-bank-accounts/retrieve`
  - List US Bank Accounts: `https://docs.stripe.com/api/v2/core/vault/us-bank-accounts/list`
  - Archive a US Bank Account: `https://docs.stripe.com/api/v2/core/vault/us-bank-accounts/archive`
  - Confirm Microdeposits for verification: `https://docs.stripe.com/api/v2/core/vault/us-bank-accounts/confirm-microdeposits`
  - Send Microdeposits for verification: `https://docs.stripe.com/api/v2/core/vault/us-bank-accounts/send-microdeposits`
  - Unarchive a US Bank Account: `https://docs.stripe.com/api/v2/core/vault/us-bank-accounts/unarchive`
- GB Bank Accounts [v2]: `https://docs.stripe.com/api/v2/core/vault/gb-bank-accounts`
  - The GB Bank Account object: `https://docs.stripe.com/api/v2/core/vault/gb-bank-accounts/object`
  - Create a GB Bank Account: `https://docs.stripe.com/api/v2/core/vault/gb-bank-accounts/create`
  - Retrieve a GB Bank Account: `https://docs.stripe.com/api/v2/core/vault/gb-bank-accounts/retrieve`
  - List GB Bank Accounts: `https://docs.stripe.com/api/v2/core/vault/gb-bank-accounts/list`
  - Archive a GB Bank Account: `https://docs.stripe.com/api/v2/core/vault/gb-bank-accounts/archive`
  - Unarchive a GB Bank Account: `https://docs.stripe.com/api/v2/core/vault/gb-bank-accounts/unarchive`
- Balances: `https://docs.stripe.com/api/balance`
  - The Balance object: `https://docs.stripe.com/api/balance/balance_object`
  - Retrieve balance: `https://docs.stripe.com/api/balance/balance_retrieve`
- Balance Transactions: `https://docs.stripe.com/api/balance_transactions`
  - The Balance Transaction object: `https://docs.stripe.com/api/balance_transactions/object`
  - Retrieve a balance transaction: `https://docs.stripe.com/api/balance_transactions/retrieve`
  - List all balance transactions: `https://docs.stripe.com/api/balance_transactions/list`
- Charges: `https://docs.stripe.com/api/charges`
  - The Charge object: `https://docs.stripe.com/api/charges/object`
  - Create a charge: `https://docs.stripe.com/api/charges/create`
  - Update a charge: `https://docs.stripe.com/api/charges/update`
  - Retrieve a charge: `https://docs.stripe.com/api/charges/retrieve`
  - List all charges: `https://docs.stripe.com/api/charges/list`
  - Capture a charge: `https://docs.stripe.com/api/charges/capture`
  - Search charges: `https://docs.stripe.com/api/charges/search`
- Customers: `https://docs.stripe.com/api/customers`
  - The Customer object: `https://docs.stripe.com/api/customers/object`
  - Create a customer: `https://docs.stripe.com/api/customers/create`
  - Update a customer: `https://docs.stripe.com/api/customers/update`
  - Retrieve a customer: `https://docs.stripe.com/api/customers/retrieve`
  - List all customers: `https://docs.stripe.com/api/customers/list`
  - Delete a customer: `https://docs.stripe.com/api/customers/delete`
  - Search customers: `https://docs.stripe.com/api/customers/search`
- Customer Sessions: `https://docs.stripe.com/api/customer_sessions`
  - The Customer Session object: `https://docs.stripe.com/api/customer_sessions/object`
  - Create a Customer Session: `https://docs.stripe.com/api/customer_sessions/create`
- Disputes: `https://docs.stripe.com/api/disputes`
  - The Dispute object: `https://docs.stripe.com/api/disputes/object`
  - Update a dispute: `https://docs.stripe.com/api/disputes/update`
  - Retrieve a dispute: `https://docs.stripe.com/api/disputes/retrieve`
  - List all disputes: `https://docs.stripe.com/api/disputes/list`
  - Close a dispute: `https://docs.stripe.com/api/disputes/close`
- Events: `https://docs.stripe.com/api/events`
  - The Event object: `https://docs.stripe.com/api/events/object`
  - Retrieve an event: `https://docs.stripe.com/api/events/retrieve`
  - List all events: `https://docs.stripe.com/api/events/list`
  - Types of events: `https://docs.stripe.com/api/events/types`
- Events [v2]: `https://docs.stripe.com/api/v2/core/events`
  - The Event object: `https://docs.stripe.com/api/v2/core/events/object`
  - Retrieve an Event: `https://docs.stripe.com/api/v2/core/events/retrieve`
  - List Events: `https://docs.stripe.com/api/v2/core/events/list`
  - Ping an Event Destination: `https://docs.stripe.com/api/v2/core/events/ping`
  - Types of events: `https://docs.stripe.com/api/v2/core/events/event-types`
- Event Destinations [v2]: `https://docs.stripe.com/api/v2/core/event-destinations`
  - The Event Destination object: `https://docs.stripe.com/api/v2/core/event-destinations/object`
  - Create an Event Destination: `https://docs.stripe.com/api/v2/core/event-destinations/create`
  - Update an Event Destination: `https://docs.stripe.com/api/v2/core/event-destinations/update`
  - Retrieve an Event Destination: `https://docs.stripe.com/api/v2/core/event-destinations/retrieve`
  - List Event Destinations: `https://docs.stripe.com/api/v2/core/event-destinations/list`
  - Delete an Event Destination: `https://docs.stripe.com/api/v2/core/event-destinations/delete`
  - Disable an Event Destination: `https://docs.stripe.com/api/v2/core/event-destinations/disable`
  - Enable an Event Destination: `https://docs.stripe.com/api/v2/core/event-destinations/enable`
  - Event Destination event types: `https://docs.stripe.com/api/v2/core/event-destinations/event-types`
- Files: `https://docs.stripe.com/api/files`
  - The File object: `https://docs.stripe.com/api/files/object`
  - Create a file: `https://docs.stripe.com/api/files/create`
  - Retrieve a file: `https://docs.stripe.com/api/files/retrieve`
  - List all files: `https://docs.stripe.com/api/files/list`
- File Links: `https://docs.stripe.com/api/file_links`
  - The File Link object: `https://docs.stripe.com/api/file_links/object`
  - Create a file link: `https://docs.stripe.com/api/file_links/create`
  - Update a file link: `https://docs.stripe.com/api/file_links/update`
  - Retrieve a file link: `https://docs.stripe.com/api/file_links/retrieve`
  - List all file links: `https://docs.stripe.com/api/file_links/list`
- Mandates: `https://docs.stripe.com/api/mandates`
  - The Mandate object: `https://docs.stripe.com/api/mandates/object`
  - Retrieve a Mandate: `https://docs.stripe.com/api/mandates/retrieve`
- Payment Intents: `https://docs.stripe.com/api/payment_intents`
  - The PaymentIntent object: `https://docs.stripe.com/api/payment_intents/object`
  - The PaymentIntent LineItem object: `https://docs.stripe.com/api/payment_intents/line_item`
  - Create a PaymentIntent: `https://docs.stripe.com/api/payment_intents/create`
  - Update a PaymentIntent: `https://docs.stripe.com/api/payment_intents/update`
  - Retrieve a PaymentIntent: `https://docs.stripe.com/api/payment_intents/retrieve`
  - List all PaymentIntents: `https://docs.stripe.com/api/payment_intents/list`
  - List all PaymentIntent LineItems: `https://docs.stripe.com/api/payment_intents/amount_details_line_items`
  - Cancel a PaymentIntent: `https://docs.stripe.com/api/payment_intents/cancel`
  - Capture a PaymentIntent: `https://docs.stripe.com/api/payment_intents/capture`
  - Confirm a PaymentIntent: `https://docs.stripe.com/api/payment_intents/confirm`
  - Increment an authorization: `https://docs.stripe.com/api/payment_intents/increment_authorization`
  - Reconcile a customer_balance PaymentIntent: `https://docs.stripe.com/api/payment_intents/apply_customer_balance`
  - Search PaymentIntents: `https://docs.stripe.com/api/payment_intents/search`
  - Verify microdeposits on a PaymentIntent: `https://docs.stripe.com/api/payment_intents/verify_microdeposits`
- Persons [v2]: `https://docs.stripe.com/api/v2/core/persons`
  - The Person object: `https://docs.stripe.com/api/v2/core/persons/object`
  - Create a person: `https://docs.stripe.com/api/v2/core/persons/create`
  - Update a person: `https://docs.stripe.com/api/v2/core/persons/update`
  - Retrieve a person: `https://docs.stripe.com/api/v2/core/persons/retrieve`
  - List persons: `https://docs.stripe.com/api/v2/core/persons/list`
  - Delete a person: `https://docs.stripe.com/api/v2/core/persons/delete`
  - Person event types: `https://docs.stripe.com/api/v2/core/persons/event-types`
- Person Tokens [v2]: `https://docs.stripe.com/api/v2/core/person-tokens`
  - The Person Token object: `https://docs.stripe.com/api/v2/core/person-tokens/object`
  - Create a person token: `https://docs.stripe.com/api/v2/core/person-tokens/create`
  - Retrieve a person token: `https://docs.stripe.com/api/v2/core/person-tokens/retrieve`
- Setup Intents: `https://docs.stripe.com/api/setup_intents`
  - The SetupIntent object: `https://docs.stripe.com/api/setup_intents/object`
  - Create a SetupIntent: `https://docs.stripe.com/api/setup_intents/create`
  - Update a SetupIntent: `https://docs.stripe.com/api/setup_intents/update`
  - Retrieve a SetupIntent: `https://docs.stripe.com/api/setup_intents/retrieve`
  - List all SetupIntents: `https://docs.stripe.com/api/setup_intents/list`
  - Cancel a SetupIntent: `https://docs.stripe.com/api/setup_intents/cancel`
  - Confirm a SetupIntent: `https://docs.stripe.com/api/setup_intents/confirm`
  - Verify microdeposits on a SetupIntent: `https://docs.stripe.com/api/setup_intents/verify_microdeposits`
- Setup Attempts: `https://docs.stripe.com/api/setup_attempts`
  - The SetupAttempt object: `https://docs.stripe.com/api/setup_attempts/object`
  - List all SetupAttempts: `https://docs.stripe.com/api/setup_attempts/list`
- 3DS Authentications: `https://docs.stripe.com/api/three-d-secure/authentication`
  - The 3DS Authentication object: `https://docs.stripe.com/api/three-d-secure/authentication/object`
  - Create a 3DS Authentication: `https://docs.stripe.com/api/three-d-secure/authentication/create`
  - Retrieve a 3DS Authentication: `https://docs.stripe.com/api/three-d-secure/authentication/retrieve`
  - List all 3D Secure Authentications: `https://docs.stripe.com/api/three-d-secure/authentication/list`
  - Cancel a 3DS Authentication: `https://docs.stripe.com/api/three-d-secure/authentication/cancel`
  - Submit a 3DS Authentication: `https://docs.stripe.com/api/three-d-secure/authentication/submit`
- Payouts: `https://docs.stripe.com/api/payouts`
  - The Payout object: `https://docs.stripe.com/api/payouts/object`
  - Create a payout: `https://docs.stripe.com/api/payouts/create`
  - Update a payout: `https://docs.stripe.com/api/payouts/update`
  - Retrieve a payout: `https://docs.stripe.com/api/payouts/retrieve`
  - List all payouts: `https://docs.stripe.com/api/payouts/list`
  - Cancel a payout: `https://docs.stripe.com/api/payouts/cancel`
  - Reverse a payout: `https://docs.stripe.com/api/payouts/reverse`
- Refunds: `https://docs.stripe.com/api/refunds`
  - The Refund object: `https://docs.stripe.com/api/refunds/object`
  - Create a refund: `https://docs.stripe.com/api/refunds/create`
  - Update a refund: `https://docs.stripe.com/api/refunds/update`
  - Retrieve a refund: `https://docs.stripe.com/api/refunds/retrieve`
  - List all refunds: `https://docs.stripe.com/api/refunds/list`
  - Cancel a refund: `https://docs.stripe.com/api/refunds/cancel`
- Confirmation Tokens: `https://docs.stripe.com/api/confirmation_tokens`
  - The Confirmation Token object: `https://docs.stripe.com/api/confirmation_tokens/object`
  - Retrieve a ConfirmationToken: `https://docs.stripe.com/api/confirmation_tokens/retrieve`
  - Create a test Confirmation Token: `https://docs.stripe.com/api/confirmation_tokens/test_create`
- Tokens: `https://docs.stripe.com/api/tokens`
  - The Token object: `https://docs.stripe.com/api/tokens/object`
  - Create a bank account token: `https://docs.stripe.com/api/tokens/create_bank_account`
  - Create a card token: `https://docs.stripe.com/api/tokens/create_card`
  - Create a CVC update token: `https://docs.stripe.com/api/tokens/create_cvc_update`
  - Create a person token: `https://docs.stripe.com/api/tokens/create_person`
  - Create a PII token: `https://docs.stripe.com/api/tokens/create_pii`
  - Create an account token: `https://docs.stripe.com/api/tokens/create_account`
  - Retrieve a token: `https://docs.stripe.com/api/tokens/retrieve`
- Ephemeral Keys: `https://docs.stripe.com/api/ephemeral_keys`
  - The Ephemeral Key object: `https://docs.stripe.com/api/ephemeral_keys/object`
  - Create an ephemeral key: `https://docs.stripe.com/api/ephemeral_keys/create`
  - Immediately invalidate an ephemeral key: `https://docs.stripe.com/api/ephemeral_keys/delete`

#### Group 3: Payment Methods [expanded by default]
- Payment Methods: `https://docs.stripe.com/api/payment_methods`
  - The PaymentMethod object: `https://docs.stripe.com/api/payment_methods/object`
  - Create a PaymentMethod: `https://docs.stripe.com/api/payment_methods/create`
  - Update a PaymentMethod: `https://docs.stripe.com/api/payment_methods/update`
  - Retrieve a PaymentMethod: `https://docs.stripe.com/api/payment_methods/retrieve`
  - Retrieve a Customer's PaymentMethod: `https://docs.stripe.com/api/payment_methods/customer`
  - List PaymentMethods: `https://docs.stripe.com/api/payment_methods/list`
  - List a Customer's PaymentMethods: `https://docs.stripe.com/api/payment_methods/customer_list`
  - Attach a PaymentMethod to a Customer: `https://docs.stripe.com/api/payment_methods/attach`
  - Detach a PaymentMethod from a Customer: `https://docs.stripe.com/api/payment_methods/detach`
- Payment Method Configurations: `https://docs.stripe.com/api/payment_method_configurations`
  - The Payment Method Configuration object: `https://docs.stripe.com/api/payment_method_configurations/object`
  - Create a payment method configuration: `https://docs.stripe.com/api/payment_method_configurations/create`
  - Update payment method configuration: `https://docs.stripe.com/api/payment_method_configurations/update`
  - Retrieve payment method configuration: `https://docs.stripe.com/api/payment_method_configurations/retrieve`
  - List payment method configurations: `https://docs.stripe.com/api/payment_method_configurations/list`
- Payment Method Domains: `https://docs.stripe.com/api/payment_method_domains`
  - The PaymentMethodDomain object: `https://docs.stripe.com/api/payment_method_domains/object`
  - Create a payment method domain: `https://docs.stripe.com/api/payment_method_domains/create`
  - Update a payment method domain: `https://docs.stripe.com/api/payment_method_domains/update`
  - Retrieve a payment method domain: `https://docs.stripe.com/api/payment_method_domains/retrieve`
  - List payment method domains: `https://docs.stripe.com/api/payment_method_domains/list`
  - Validate an existing payment method domain: `https://docs.stripe.com/api/payment_method_domains/validate`
- Bank Accounts: `https://docs.stripe.com/api/customer_bank_accounts`
  - The Bank Account object: `https://docs.stripe.com/api/customer_bank_accounts/object`
  - Create a bank account: `https://docs.stripe.com/api/customer_bank_accounts/create`
  - Update a bank account: `https://docs.stripe.com/api/customer_bank_accounts/update`
  - Retrieve a bank account: `https://docs.stripe.com/api/customer_bank_accounts/retrieve`
  - List all bank accounts: `https://docs.stripe.com/api/customer_bank_accounts/list`
  - Delete a bank account: `https://docs.stripe.com/api/customer_bank_accounts/delete`
  - Verify a bank account: `https://docs.stripe.com/api/customer_bank_accounts/verify`
- Cash Balances: `https://docs.stripe.com/api/cash_balance`
  - The Cash balance object: `https://docs.stripe.com/api/cash_balance/object`
  - Update a cash balance's settings: `https://docs.stripe.com/api/cash_balance/update`
  - Retrieve a cash balance: `https://docs.stripe.com/api/cash_balance/retrieve`
- Cash Balance Transactions: `https://docs.stripe.com/api/cash_balance_transactions`
  - The Cash Balance Transaction object: `https://docs.stripe.com/api/cash_balance_transactions/object`
  - Create or retrieve funding instructions for a customer cash balance: `https://docs.stripe.com/api/cash_balance_transactions/create_or_retrieve_funding_instructions`
  - Retrieve a cash balance transaction: `https://docs.stripe.com/api/cash_balance_transactions/retrieve`
  - List cash balance transactions: `https://docs.stripe.com/api/cash_balance_transactions/list`
  - Fund a cash balance in sandbox: `https://docs.stripe.com/api/cash_balance_transactions/fund_cash_balance`
- Cards: `https://docs.stripe.com/api/cards`
  - The Card object: `https://docs.stripe.com/api/cards/object`
  - Create a card: `https://docs.stripe.com/api/cards/create`
  - Update a card: `https://docs.stripe.com/api/cards/update`
  - Retrieve a card: `https://docs.stripe.com/api/cards/retrieve`
  - List all cards: `https://docs.stripe.com/api/cards/list`
  - Delete a card: `https://docs.stripe.com/api/cards/delete`
- Sources: `https://docs.stripe.com/api/sources`
  - The Source object: `https://docs.stripe.com/api/sources/object`
  - Create a source: `https://docs.stripe.com/api/sources/create`
  - Update a source: `https://docs.stripe.com/api/sources/update`
  - Retrieve a source: `https://docs.stripe.com/api/sources/retrieve`
  - Attach a source: `https://docs.stripe.com/api/sources/attach`
  - Detach a source: `https://docs.stripe.com/api/sources/detach`

#### Group 4: Money Management [collapsed by default]
- Adjustments: `https://docs.stripe.com/api/v2/money-management/adjustments`
  - The Adjustment object: `https://docs.stripe.com/api/v2/money-management/adjustments/object`
  - Retrieve an Adjustment: `https://docs.stripe.com/api/v2/money-management/adjustments/retrieve`
  - List Adjustments: `https://docs.stripe.com/api/v2/money-management/adjustments/list`
  - Adjustment event types: `https://docs.stripe.com/api/v2/money-management/adjustments/event-types`
- Financial Accounts: `https://docs.stripe.com/api/v2/money-management/financial-accounts`
  - The Financial Account object: `https://docs.stripe.com/api/v2/money-management/financial-accounts/object`
  - Update a Financial Account: `https://docs.stripe.com/api/v2/money-management/financial-accounts/update`
  - Retrieve a Financial Account: `https://docs.stripe.com/api/v2/money-management/financial-accounts/retrieve`
  - List Financial Accounts: `https://docs.stripe.com/api/v2/money-management/financial-accounts/list`
  - Financial Account event types: `https://docs.stripe.com/api/v2/money-management/financial-accounts/event-types`
- Financial Addresses: `https://docs.stripe.com/api/v2/money-management/financial-addresses`
  - The Financial Address object: `https://docs.stripe.com/api/v2/money-management/financial-addresses/object`
  - The Financial Address Credit Simulation object: `https://docs.stripe.com/api/v2/money-management/financial-addresses/credit-simulation/object`
  - Create a Financial Address: `https://docs.stripe.com/api/v2/money-management/financial-addresses/create`
  - Retrieve a Financial Address: `https://docs.stripe.com/api/v2/money-management/financial-addresses/retrieve`
  - List Financial Addresses: `https://docs.stripe.com/api/v2/money-management/financial-addresses/list`
  - Credit a Financial Address: `https://docs.stripe.com/api/v2/money-management/financial-addresses/credit`
  - Financial Address event types: `https://docs.stripe.com/api/v2/money-management/financial-addresses/event-types`
- Inbound Transfers: `https://docs.stripe.com/api/v2/money-management/inbound-transfers`
  - The Inbound Transfer object: `https://docs.stripe.com/api/v2/money-management/inbound-transfers/object`
  - Create an Inbound Transfer: `https://docs.stripe.com/api/v2/money-management/inbound-transfers/create`
  - Retrieve an Inbound Transfer: `https://docs.stripe.com/api/v2/money-management/inbound-transfers/retrieve`
  - List Inbound Transfers: `https://docs.stripe.com/api/v2/money-management/inbound-transfers/list`
  - Inbound Transfer event types: `https://docs.stripe.com/api/v2/money-management/inbound-transfers/event-types`
- Outbound Payments: `https://docs.stripe.com/api/v2/money-management/outbound-payments`
  - The Outbound Payment object: `https://docs.stripe.com/api/v2/money-management/outbound-payments/object`
  - Create an Outbound Payment: `https://docs.stripe.com/api/v2/money-management/outbound-payments/create`
  - Retrieve an Outbound Payment: `https://docs.stripe.com/api/v2/money-management/outbound-payments/retrieve`
  - List Outbound Payments: `https://docs.stripe.com/api/v2/money-management/outbound-payments/list`
  - Cancel an Outbound Payment: `https://docs.stripe.com/api/v2/money-management/outbound-payments/cancel`
  - Outbound Payment event types: `https://docs.stripe.com/api/v2/money-management/outbound-payments/event-types`
- Outbound Setup Intents: `https://docs.stripe.com/api/v2/money-management/outbound-setup-intents`
  - The Outbound Setup Intent object: `https://docs.stripe.com/api/v2/money-management/outbound-setup-intents/object`
  - Create an Outbound Setup Intent: `https://docs.stripe.com/api/v2/money-management/outbound-setup-intents/create`
  - Update an Outbound Setup Intent: `https://docs.stripe.com/api/v2/money-management/outbound-setup-intents/update`
  - Retrieve an Outbound Setup Intent: `https://docs.stripe.com/api/v2/money-management/outbound-setup-intents/retrieve`
  - List Outbound Setup Intents: `https://docs.stripe.com/api/v2/money-management/outbound-setup-intents/list`
  - Cancel an Outbound Setup Intent: `https://docs.stripe.com/api/v2/money-management/outbound-setup-intents/cancel`
- Payout Intents: `https://docs.stripe.com/api/v2/money-management/payout-intents`
  - The Payout Intent object: `https://docs.stripe.com/api/v2/money-management/payout-intents/object`
  - Create a Payout Intent: `https://docs.stripe.com/api/v2/money-management/payout-intents/create`
  - Update a Payout Intent: `https://docs.stripe.com/api/v2/money-management/payout-intents/update`
  - Retrieve a Payout Intent: `https://docs.stripe.com/api/v2/money-management/payout-intents/retrieve`
  - List Payout Intents: `https://docs.stripe.com/api/v2/money-management/payout-intents/list`
  - Cancel a Payout Intent: `https://docs.stripe.com/api/v2/money-management/payout-intents/cancel`
  - Confirm a Payout Intent: `https://docs.stripe.com/api/v2/money-management/payout-intents/confirm`
  - Refresh a Payout Intent's recipient verification: `https://docs.stripe.com/api/v2/money-management/payout-intents/refresh-recipient-verification`
  - Refresh a PayoutIntent’s FX quote: `https://docs.stripe.com/api/v2/money-management/payout-intents/fx-quote`
  - Payout Intent event types: `https://docs.stripe.com/api/v2/money-management/payout-intents/event-types`
- Payout Methods: `https://docs.stripe.com/api/v2/money-management/payout-methods`
  - The Payout Method object: `https://docs.stripe.com/api/v2/money-management/payout-methods/object`
  - Retrieve a Payout Method: `https://docs.stripe.com/api/v2/money-management/payout-methods/retrieve`
  - List Payout Methods: `https://docs.stripe.com/api/v2/money-management/payout-methods/list`
  - Archive a Payout Method: `https://docs.stripe.com/api/v2/money-management/payout-methods/archive`
  - Unarchive a Payout Method: `https://docs.stripe.com/api/v2/money-management/payout-methods/unarchive`
  - Payout Method event types: `https://docs.stripe.com/api/v2/money-management/payout-methods/event-types`
- Payout Methods Bank Account Specs: `https://docs.stripe.com/api/v2/money-management/payout-methods-bank-account-specs`
  - The Payout Methods Bank Account Spec object: `https://docs.stripe.com/api/v2/money-management/payout-methods-bank-account-specs/object`
  - Retrieve Bank Account Specification by country: `https://docs.stripe.com/api/v2/money-management/payout-methods-bank-account-specs/retrieve`
- Received Credits: `https://docs.stripe.com/api/v2/money-management/received-credits`
  - The Received Credit object: `https://docs.stripe.com/api/v2/money-management/received-credits/object`
  - Retrieve a Received Credit: `https://docs.stripe.com/api/v2/money-management/received-credits/retrieve`
  - List Received Credits: `https://docs.stripe.com/api/v2/money-management/received-credits/list`
  - Received Credit event types: `https://docs.stripe.com/api/v2/money-management/received-credits/event-types`
- Recipient Verifications: `https://docs.stripe.com/api/v2/money-management/recipient-verifications`
  - The Recipient Verification object: `https://docs.stripe.com/api/v2/money-management/recipient-verifications/object`
  - Create a Recipient Verification: `https://docs.stripe.com/api/v2/money-management/recipient-verifications/create`
  - Retrieve a Recipient Verification: `https://docs.stripe.com/api/v2/money-management/recipient-verifications/retrieve`
  - Acknowledge a Recipient Verification: `https://docs.stripe.com/api/v2/money-management/recipient-verifications/acknowledge`
  - Create a test recipient verification: `https://docs.stripe.com/api/v2/money-management/recipient-verifications/test-helper-create`
  - Recipient Verification event types: `https://docs.stripe.com/api/v2/money-management/recipient-verifications/event-types`
- Transactions: `https://docs.stripe.com/api/v2/money-management/transactions`
  - The Transaction object: `https://docs.stripe.com/api/v2/money-management/transactions/object`
  - Update a Transaction: `https://docs.stripe.com/api/v2/money-management/transactions/update`
  - Retrieve a Transaction: `https://docs.stripe.com/api/v2/money-management/transactions/retrieve`
  - List Transactions: `https://docs.stripe.com/api/v2/money-management/transactions/list`
  - Refresh regulatory receipt a Transaction: `https://docs.stripe.com/api/v2/money-management/transactions/refresh-regulatory-receipt`
  - Transaction event types: `https://docs.stripe.com/api/v2/money-management/transactions/event-types`
- Transaction Entries: `https://docs.stripe.com/api/v2/money-management/transaction-entries`
  - The Transaction Entry object: `https://docs.stripe.com/api/v2/money-management/transaction-entries/object`
  - Retrieve a Transaction Entry: `https://docs.stripe.com/api/v2/money-management/transaction-entries/retrieve`
  - List Transaction Entries: `https://docs.stripe.com/api/v2/money-management/transaction-entries/list`

#### Group 5: Products [expanded by default]
- Products: `https://docs.stripe.com/api/products`
  - The Product object: `https://docs.stripe.com/api/products/object`
  - Create a product: `https://docs.stripe.com/api/products/create`
  - Update a product: `https://docs.stripe.com/api/products/update`
  - Retrieve a product: `https://docs.stripe.com/api/products/retrieve`
  - List all products: `https://docs.stripe.com/api/products/list`
  - Delete a product: `https://docs.stripe.com/api/products/delete`
  - Search products: `https://docs.stripe.com/api/products/search`
- Prices: `https://docs.stripe.com/api/prices`
  - The Price object: `https://docs.stripe.com/api/prices/object`
  - Create a price: `https://docs.stripe.com/api/prices/create`
  - Update a price: `https://docs.stripe.com/api/prices/update`
  - Retrieve a price: `https://docs.stripe.com/api/prices/retrieve`
  - List all prices: `https://docs.stripe.com/api/prices/list`
  - Search prices: `https://docs.stripe.com/api/prices/search`
- Coupons: `https://docs.stripe.com/api/coupons`
  - The Coupon object: `https://docs.stripe.com/api/coupons/object`
  - Create a coupon: `https://docs.stripe.com/api/coupons/create`
  - Update a coupon: `https://docs.stripe.com/api/coupons/update`
  - Retrieve a coupon: `https://docs.stripe.com/api/coupons/retrieve`
  - List all coupons: `https://docs.stripe.com/api/coupons/list`
  - Delete a coupon: `https://docs.stripe.com/api/coupons/delete`
- Promotion Codes: `https://docs.stripe.com/api/promotion_codes`
  - The Promotion Code object: `https://docs.stripe.com/api/promotion_codes/object`
  - Create a promotion code: `https://docs.stripe.com/api/promotion_codes/create`
  - Update a promotion code: `https://docs.stripe.com/api/promotion_codes/update`
  - Retrieve a promotion code: `https://docs.stripe.com/api/promotion_codes/retrieve`
  - List all promotion codes: `https://docs.stripe.com/api/promotion_codes/list`
- Discounts: `https://docs.stripe.com/api/discounts`
  - The Discount object: `https://docs.stripe.com/api/discounts/object`
  - Delete a customer discount: `https://docs.stripe.com/api/discounts/delete`
  - Delete a subscription discount: `https://docs.stripe.com/api/discounts/subscription_delete`
- Tax Codes: `https://docs.stripe.com/api/tax_codes`
  - The Tax Code object: `https://docs.stripe.com/api/tax_codes/object`
  - Retrieve a tax code: `https://docs.stripe.com/api/tax_codes/retrieve`
  - List all tax codes: `https://docs.stripe.com/api/tax_codes/list`
- Tax Rates: `https://docs.stripe.com/api/tax_rates`
  - The Tax Rate object: `https://docs.stripe.com/api/tax_rates/object`
  - Create a tax rate: `https://docs.stripe.com/api/tax_rates/create`
  - Update a tax rate: `https://docs.stripe.com/api/tax_rates/update`
  - Retrieve a tax rate: `https://docs.stripe.com/api/tax_rates/retrieve`
  - List all tax rates: `https://docs.stripe.com/api/tax_rates/list`
- Shipping Rates: `https://docs.stripe.com/api/shipping_rates`
  - The Shipping Rate object: `https://docs.stripe.com/api/shipping_rates/object`
  - Create a shipping rate: `https://docs.stripe.com/api/shipping_rates/create`
  - Update a shipping rate: `https://docs.stripe.com/api/shipping_rates/update`
  - Retrieve a shipping rate: `https://docs.stripe.com/api/shipping_rates/retrieve`
  - List all shipping rates: `https://docs.stripe.com/api/shipping_rates/list`

#### Group 6: Product Catalog [expanded by default]
- Trial Offers: `https://docs.stripe.com/api/product-catalog/trial-offer`
  - The Trial Offer object: `https://docs.stripe.com/api/product-catalog/trial-offer/object`
  - Create a trial offer: `https://docs.stripe.com/api/product-catalog/trial-offer/create`
  - Update a trial offer: `https://docs.stripe.com/api/product-catalog/trial-offer/update`
  - Retrieve a trial offer: `https://docs.stripe.com/api/product-catalog/trial-offer/retrieve`
  - List trial offers: `https://docs.stripe.com/api/product-catalog/trial-offer/list`

#### Group 7: Commerce [collapsed by default]
- Product Catalog Imports: `https://docs.stripe.com/api/v2/commerce/product-catalog-imports`
  - The Product Catalog Import object: `https://docs.stripe.com/api/v2/commerce/product-catalog-imports/object`
  - Create a Product Catalog Import: `https://docs.stripe.com/api/v2/commerce/product-catalog-imports/create`
  - Retrieve a Product Catalog Import: `https://docs.stripe.com/api/v2/commerce/product-catalog-imports/retrieve`
  - List Product Catalog Imports: `https://docs.stripe.com/api/v2/commerce/product-catalog-imports/list`
  - Product Catalog Import event types: `https://docs.stripe.com/api/v2/commerce/product-catalog-imports/event-types`

#### Group 8: Agentic Commerce [expanded by default]
- Shared Payment Issued Tokens: `https://docs.stripe.com/api/shared-payment/issued-token`
  - The Shared Payment Issued Token object: `https://docs.stripe.com/api/shared-payment/issued-token/object`
  - Create a SharedPaymentIssuedToken: `https://docs.stripe.com/api/shared-payment/issued-token/create`
  - Retrieve a SharedPaymentIssuedToken: `https://docs.stripe.com/api/shared-payment/issued-token/retrieve`
  - Revoke a SharedPaymentIssuedToken: `https://docs.stripe.com/api/shared-payment/issued-token/revoke`
- Shared Payment Granted Tokens: `https://docs.stripe.com/api/shared-payment/granted-token`
  - The Shared Payment Granted Token object: `https://docs.stripe.com/api/shared-payment/granted-token/object`
  - Retrieve a SharedPaymentGrantedToken: `https://docs.stripe.com/api/shared-payment/granted-token/retrieve`
  - Create a test SharedPaymentGrantedToken: `https://docs.stripe.com/api/shared-payment/granted-token/create`
  - Revoke a test SharedPaymentGrantedToken: `https://docs.stripe.com/api/shared-payment/granted-token/revoke`

#### Group 9: Checkout [expanded by default]
- Checkout Sessions: `https://docs.stripe.com/api/checkout/sessions`
  - The Checkout Session object: `https://docs.stripe.com/api/checkout/sessions/object`
  - Create a Checkout Session: `https://docs.stripe.com/api/checkout/sessions/create`
  - Update a Checkout Session: `https://docs.stripe.com/api/checkout/sessions/update`
  - Retrieve a Checkout Session: `https://docs.stripe.com/api/checkout/sessions/retrieve`
  - Retrieve a Checkout Session's line items: `https://docs.stripe.com/api/checkout/sessions/line_items`
  - List all Checkout Sessions: `https://docs.stripe.com/api/checkout/sessions/list`
  - Expire a Checkout Session: `https://docs.stripe.com/api/checkout/sessions/expire`

#### Group 10: Payment Links [expanded by default]
- Payment Links: `https://docs.stripe.com/api/payment-link`
  - The Payment Link object: `https://docs.stripe.com/api/payment-link/object`
  - Create a payment link: `https://docs.stripe.com/api/payment-link/create`
  - Update a payment link: `https://docs.stripe.com/api/payment-link/update`
  - Retrieve payment link: `https://docs.stripe.com/api/payment-link/retrieve`
  - Retrieve a payment link's line items: `https://docs.stripe.com/api/payment-link/retrieve-line-items`
  - List all payment links: `https://docs.stripe.com/api/payment-link/list`

#### Group 11: Billing [expanded by default]
- Alerts: `https://docs.stripe.com/api/billing/alert`
  - The Alert object: `https://docs.stripe.com/api/billing/alert/object`
  - The Billing Alert Notification object: `https://docs.stripe.com/api/billing/alert/notifications/object`
  - Create a billing alert: `https://docs.stripe.com/api/billing/alert/create`
  - Retrieve a billing alert: `https://docs.stripe.com/api/billing/alert/retrieve`
  - List billing alert notifications: `https://docs.stripe.com/api/billing/alert/notifications/list`
  - List billing alerts: `https://docs.stripe.com/api/billing/alert/list`
  - Activate a billing alert: `https://docs.stripe.com/api/billing/alert/activate`
  - Archive a billing alert: `https://docs.stripe.com/api/billing/alert/archive`
  - Deactivate a billing alert: `https://docs.stripe.com/api/billing/alert/deactivate`
- Credit Balance Summaries: `https://docs.stripe.com/api/billing/credit-balance-summary`
  - The Credit Balance Summary object: `https://docs.stripe.com/api/billing/credit-balance-summary/object`
  - Retrieve the credit balance summary for a customer: `https://docs.stripe.com/api/billing/credit-balance-summary/retrieve`
- Credit Balance Transactions: `https://docs.stripe.com/api/billing/credit-balance-transaction`
  - The Credit Balance Transaction object: `https://docs.stripe.com/api/billing/credit-balance-transaction/object`
  - Retrieve a credit balance transaction: `https://docs.stripe.com/api/billing/credit-balance-transaction/retrieve`
  - List credit balance transactions: `https://docs.stripe.com/api/billing/credit-balance-transaction/list`
- Credit Grants: `https://docs.stripe.com/api/billing/credit-grant`
  - The Credit Grant object: `https://docs.stripe.com/api/billing/credit-grant/object`
  - Create a credit grant: `https://docs.stripe.com/api/billing/credit-grant/create`
  - Update a credit grant: `https://docs.stripe.com/api/billing/credit-grant/update`
  - Retrieve a credit grant: `https://docs.stripe.com/api/billing/credit-grant/retrieve`
  - List credit grants: `https://docs.stripe.com/api/billing/credit-grant/list`
  - Expire a credit grant: `https://docs.stripe.com/api/billing/credit-grant/expire`
  - Void a credit grant: `https://docs.stripe.com/api/billing/credit-grant/void`
- Credit Notes: `https://docs.stripe.com/api/credit_notes`
  - The Credit Note object: `https://docs.stripe.com/api/credit_notes/object`
  - The Credit Note Line Item object: `https://docs.stripe.com/api/credit_notes/line_item`
  - Create a credit note: `https://docs.stripe.com/api/credit_notes/create`
  - Update a credit note: `https://docs.stripe.com/api/credit_notes/update`
  - Retrieve a credit note: `https://docs.stripe.com/api/credit_notes/retrieve`
  - Retrieve a credit note preview's line items: `https://docs.stripe.com/api/credit_notes/preview_lines`
  - Retrieve a credit note's line items: `https://docs.stripe.com/api/credit_notes/lines`
  - List all credit notes: `https://docs.stripe.com/api/credit_notes/list`
  - Preview a credit note: `https://docs.stripe.com/api/credit_notes/preview`
  - Void a credit note: `https://docs.stripe.com/api/credit_notes/void`
- Customer Balance Transactions: `https://docs.stripe.com/api/customer_balance_transactions`
  - The Customer Balance Transaction object: `https://docs.stripe.com/api/customer_balance_transactions/object`
  - Create a customer balance transaction: `https://docs.stripe.com/api/customer_balance_transactions/create`
  - Update a customer credit balance transaction: `https://docs.stripe.com/api/customer_balance_transactions/update`
  - Retrieve a customer balance transaction: `https://docs.stripe.com/api/customer_balance_transactions/retrieve`
  - List customer balance transactions: `https://docs.stripe.com/api/customer_balance_transactions/list`
- Customer Portal Configurations: `https://docs.stripe.com/api/customer_portal/configurations`
  - The Customer portal configuration object: `https://docs.stripe.com/api/customer_portal/configurations/object`
  - Create a portal configuration: `https://docs.stripe.com/api/customer_portal/configurations/create`
  - Update a portal configuration: `https://docs.stripe.com/api/customer_portal/configurations/update`
  - Retrieve a portal configuration: `https://docs.stripe.com/api/customer_portal/configurations/retrieve`
  - List portal configurations: `https://docs.stripe.com/api/customer_portal/configurations/list`
- Customer Portal Sessions: `https://docs.stripe.com/api/customer_portal/sessions`
  - The Customer Portal Session object: `https://docs.stripe.com/api/customer_portal/sessions/object`
  - Create a portal session: `https://docs.stripe.com/api/customer_portal/sessions/create`
- Feedback Options: `https://docs.stripe.com/api/billing/feedback-option`
  - The Feedback Option object: `https://docs.stripe.com/api/billing/feedback-option/object`
  - Create a feedback option: `https://docs.stripe.com/api/billing/feedback-option/create`
  - Update a feedback option: `https://docs.stripe.com/api/billing/feedback-option/update`
  - Retrieve a feedback option: `https://docs.stripe.com/api/billing/feedback-option/retrieve`
  - List all feedback options: `https://docs.stripe.com/api/billing/feedback-option/list`
  - Deactivate a feedback option: `https://docs.stripe.com/api/billing/feedback-option/deactivate`
- Invoices: `https://docs.stripe.com/api/invoices`
  - The Invoice object: `https://docs.stripe.com/api/invoices/object`
  - Create a preview invoice: `https://docs.stripe.com/api/invoices/create_preview`
  - Create an invoice: `https://docs.stripe.com/api/invoices/create`
  - Update an invoice: `https://docs.stripe.com/api/invoices/update`
  - Retrieve an invoice: `https://docs.stripe.com/api/invoices/retrieve`
  - List all invoices: `https://docs.stripe.com/api/invoices/list`
  - Delete a draft invoice: `https://docs.stripe.com/api/invoices/delete`
  - Attach a payment to an Invoice: `https://docs.stripe.com/api/invoices/attach_payment`
  - Finalize an invoice: `https://docs.stripe.com/api/invoices/finalize`
  - Mark an invoice as uncollectible: `https://docs.stripe.com/api/invoices/mark_uncollectible`
  - Pay an invoice: `https://docs.stripe.com/api/invoices/pay`
  - Search invoices: `https://docs.stripe.com/api/invoices/search`
  - Send an invoice for manual payment: `https://docs.stripe.com/api/invoices/send`
  - Void an invoice: `https://docs.stripe.com/api/invoices/void`
- Invoice Items: `https://docs.stripe.com/api/invoiceitems`
  - The Invoice Item object: `https://docs.stripe.com/api/invoiceitems/object`
  - Create an invoice item: `https://docs.stripe.com/api/invoiceitems/create`
  - Update an invoice item: `https://docs.stripe.com/api/invoiceitems/update`
  - Retrieve an invoice item: `https://docs.stripe.com/api/invoiceitems/retrieve`
  - List all invoice items: `https://docs.stripe.com/api/invoiceitems/list`
  - Delete an invoice item: `https://docs.stripe.com/api/invoiceitems/delete`
- Invoice Line Items: `https://docs.stripe.com/api/invoice-line-item`
  - The Invoice Line Item object: `https://docs.stripe.com/api/invoice-line-item/object`
  - Update an invoice's line item: `https://docs.stripe.com/api/invoice-line-item/update`
  - Retrieve an invoice's line items: `https://docs.stripe.com/api/invoice-line-item/retrieve`
  - Bulk add invoice line items: `https://docs.stripe.com/api/invoice-line-item/bulk`
  - Bulk remove invoice line items: `https://docs.stripe.com/api/invoice-line-item/invoices/remove-lines/bulk`
  - Bulk update invoice line items: `https://docs.stripe.com/api/invoice-line-item/invoices/update-lines/bulk`
- Invoice Payments: `https://docs.stripe.com/api/invoice-payment`
  - The Invoice Payment object: `https://docs.stripe.com/api/invoice-payment/object`
  - Retrieve an InvoicePayment: `https://docs.stripe.com/api/invoice-payment/retrieve`
  - List all payments for an invoice: `https://docs.stripe.com/api/invoice-payment/list`
- Invoice Rendering Templates: `https://docs.stripe.com/api/invoice-rendering-template`
  - The Invoice Rendering Template object: `https://docs.stripe.com/api/invoice-rendering-template/object`
  - Retrieve an invoice rendering template: `https://docs.stripe.com/api/invoice-rendering-template/retrieve`
  - List all invoice rendering templates: `https://docs.stripe.com/api/invoice-rendering-template/list`
  - Archive an invoice rendering template: `https://docs.stripe.com/api/invoice-rendering-template/archive`
  - Unarchive an invoice rendering template: `https://docs.stripe.com/api/invoice-rendering-template/unarchive`
- Billing Meters: `https://docs.stripe.com/api/billing/meter`
  - The Billing Meter object: `https://docs.stripe.com/api/billing/meter/object`
  - Create a billing meter: `https://docs.stripe.com/api/billing/meter/create`
  - Update a billing meter: `https://docs.stripe.com/api/billing/meter/update`
  - Retrieve a billing meter: `https://docs.stripe.com/api/billing/meter/retrieve`
  - List billing meters: `https://docs.stripe.com/api/billing/meter/list`
  - Deactivate a billing meter: `https://docs.stripe.com/api/billing/meter/deactivate`
  - Reactivate a billing meter: `https://docs.stripe.com/api/billing/meter/reactivate`
- Billing Meter Events: `https://docs.stripe.com/api/billing/meter-event`
  - The Billing Meter Event object: `https://docs.stripe.com/api/billing/meter-event/object`
  - Create a billing meter event: `https://docs.stripe.com/api/billing/meter-event/create`
- Billing Meter Event Adjustments: `https://docs.stripe.com/api/billing/meter-event-adjustment`
  - The Billing Meter Event Adjustment object: `https://docs.stripe.com/api/billing/meter-event-adjustment/object`
  - Create a billing meter event adjustment: `https://docs.stripe.com/api/billing/meter-event-adjustment/create`
- Meter Event Adjustments [v2]: `https://docs.stripe.com/api/v2/billing/meter-event-adjustments`
  - The Meter Event Adjustment object: `https://docs.stripe.com/api/v2/billing/meter-event-adjustments/object`
  - Create a Meter Event Adjustment: `https://docs.stripe.com/api/v2/billing/meter-event-adjustments/create`
- Meter Event Streams [v2]: `https://docs.stripe.com/api/v2/meter-event-streams`
  - The Meter Event Session object: `https://docs.stripe.com/api/v2/meter-event-streams/meter-event-sessions/object`
  - Create a Meter Event Stream Authentication Session: `https://docs.stripe.com/api/v2/meter-event-streams/meter-event-sessions/create`
  - Create a Meter Event with asynchronous validation: `https://docs.stripe.com/api/v2/billing/meter-event-sessions/create-async`
- Billing Meter Event Summaries: `https://docs.stripe.com/api/billing/meter-event-summary`
  - The Billing Meter Event Summary object: `https://docs.stripe.com/api/billing/meter-event-summary/object`
  - List billing meter event summaries: `https://docs.stripe.com/api/billing/meter-event-summary/list`
- Meter Events [v2]: `https://docs.stripe.com/api/v2/meter-events`
  - The Meter Event object: `https://docs.stripe.com/api/v2/billing/meter-events/object`
  - Create a Meter Event with synchronous validation: `https://docs.stripe.com/api/v2/billing/meter-events/create`
- Plans: `https://docs.stripe.com/api/plans`
  - The Plan object: `https://docs.stripe.com/api/plans/object`
  - Create a plan: `https://docs.stripe.com/api/plans/create`
  - Update a plan: `https://docs.stripe.com/api/plans/update`
  - Retrieve a plan: `https://docs.stripe.com/api/plans/retrieve`
  - List all plans: `https://docs.stripe.com/api/plans/list`
  - Delete a plan: `https://docs.stripe.com/api/plans/delete`
- Quotes: `https://docs.stripe.com/api/quotes`
  - The Quote object: `https://docs.stripe.com/api/quotes/object`
  - Create a quote: `https://docs.stripe.com/api/quotes/create`
  - Update a quote: `https://docs.stripe.com/api/quotes/update`
  - Retrieve a quote: `https://docs.stripe.com/api/quotes/retrieve`
  - Retrieve a quote's line items: `https://docs.stripe.com/api/quotes/line_items/list`
  - Retrieve a quote's upfront line items: `https://docs.stripe.com/api/quotes/line_items/upfront/list`
  - List all quotes: `https://docs.stripe.com/api/quotes/list`
  - Accept a quote: `https://docs.stripe.com/api/quotes/accept`
  - Cancel a quote: `https://docs.stripe.com/api/quotes/cancel`
  - Download quote PDF: `https://docs.stripe.com/api/quotes/pdf`
  - Finalize a quote: `https://docs.stripe.com/api/quotes/finalize`
- Subscriptions: `https://docs.stripe.com/api/subscriptions`
  - The Subscription object: `https://docs.stripe.com/api/subscriptions/object`
  - Create a subscription: `https://docs.stripe.com/api/subscriptions/create`
  - Update a subscription: `https://docs.stripe.com/api/subscriptions/update`
  - Retrieve a subscription: `https://docs.stripe.com/api/subscriptions/retrieve`
  - List subscriptions: `https://docs.stripe.com/api/subscriptions/list`
  - Cancel a subscription: `https://docs.stripe.com/api/subscriptions/cancel`
  - Migrate a subscription: `https://docs.stripe.com/api/subscriptions/migrate`
  - Pause a subscription: `https://docs.stripe.com/api/subscriptions/pause`
  - Resume a subscription: `https://docs.stripe.com/api/subscriptions/resume`
  - Search subscriptions: `https://docs.stripe.com/api/subscriptions/search`
- Subscription Items: `https://docs.stripe.com/api/subscription_items`
  - The Subscription Item object: `https://docs.stripe.com/api/subscription_items/object`
  - Create a subscription item: `https://docs.stripe.com/api/subscription_items/create`
  - Update a subscription item: `https://docs.stripe.com/api/subscription_items/update`
  - Retrieve a subscription item: `https://docs.stripe.com/api/subscription_items/retrieve`
  - List all subscription items: `https://docs.stripe.com/api/subscription_items/list`
  - Delete a subscription item: `https://docs.stripe.com/api/subscription_items/delete`
- Subscription Schedules: `https://docs.stripe.com/api/subscription_schedules`
  - The Subscription Schedule object: `https://docs.stripe.com/api/subscription_schedules/object`
  - Create a schedule: `https://docs.stripe.com/api/subscription_schedules/create`
  - Update a schedule: `https://docs.stripe.com/api/subscription_schedules/update`
  - Retrieve a schedule: `https://docs.stripe.com/api/subscription_schedules/retrieve`
  - List all schedules: `https://docs.stripe.com/api/subscription_schedules/list`
  - Cancel a schedule: `https://docs.stripe.com/api/subscription_schedules/cancel`
  - Release a schedule: `https://docs.stripe.com/api/subscription_schedules/release`
- Tax IDs: `https://docs.stripe.com/api/tax_ids`
  - The Tax ID object: `https://docs.stripe.com/api/tax_ids/object`
  - Create a Customer tax ID: `https://docs.stripe.com/api/tax_ids/customer_create`
  - Create a tax ID: `https://docs.stripe.com/api/tax_ids/create`
  - Retrieve a Customer tax ID: `https://docs.stripe.com/api/tax_ids/customer_retrieve`
  - Retrieve a tax ID: `https://docs.stripe.com/api/tax_ids/retrieve`
  - List all Customer tax IDs: `https://docs.stripe.com/api/tax_ids/customer_list`
  - List all tax IDs: `https://docs.stripe.com/api/tax_ids/list`
  - Delete a Customer tax ID: `https://docs.stripe.com/api/tax_ids/customer_delete`
  - Delete a tax ID: `https://docs.stripe.com/api/tax_ids/delete`
- Test Clocks: `https://docs.stripe.com/api/test_clocks`
  - The Test Clock object: `https://docs.stripe.com/api/test_clocks/object`
  - Create a test clock: `https://docs.stripe.com/api/test_clocks/create`
  - Retrieve a test clock: `https://docs.stripe.com/api/test_clocks/retrieve`
  - List all test clocks: `https://docs.stripe.com/api/test_clocks/list`
  - Delete a test clock: `https://docs.stripe.com/api/test_clocks/delete`
  - Advance a test clock: `https://docs.stripe.com/api/test_clocks/advance`

#### Group 12: Capital [expanded by default]
- Financing Offers: `https://docs.stripe.com/api/capital/financing_offers`
  - The Financing offer object: `https://docs.stripe.com/api/capital/connect_financing_object`
  - Retrieve a given financing offer: `https://docs.stripe.com/api/capital/financing_offers/retrieve`
  - List financing offers: `https://docs.stripe.com/api/capital/financing_offers/list`
  - Mark that a financing offer has been delivered: `https://docs.stripe.com/api/capital/financing_offers/mark_delivered`
- Financing Summaries: `https://docs.stripe.com/api/capital/financing_summary`
  - The Financing Summary object: `https://docs.stripe.com/api/capital/financing_summary_object`
  - Retrieve financing summary: `https://docs.stripe.com/api/capital/financing_summary/retrieve`

#### Group 13: Connect [expanded by default]
- Accounts: `https://docs.stripe.com/api/accounts`
  - The Account object: `https://docs.stripe.com/api/accounts/object`
  - Create an account: `https://docs.stripe.com/api/accounts/create`
  - Update an account: `https://docs.stripe.com/api/accounts/update`
  - Retrieve account: `https://docs.stripe.com/api/accounts/retrieve`
  - List all connected accounts: `https://docs.stripe.com/api/accounts/list`
  - Delete an account: `https://docs.stripe.com/api/accounts/delete`
  - Reject an account: `https://docs.stripe.com/api/account/reject`
  - Unreject an account: `https://docs.stripe.com/api/account/unreject`
- Login Links: `https://docs.stripe.com/api/accounts/login_link`
  - The Login Link object: `https://docs.stripe.com/api/accounts/login_link/object`
  - Create a login link: `https://docs.stripe.com/api/accounts/login_link/create`
- Account Links: `https://docs.stripe.com/api/account_links`
  - The Account Link object: `https://docs.stripe.com/api/account_links/object`
  - Create an account link: `https://docs.stripe.com/api/account_links/create`
- Account Sessions: `https://docs.stripe.com/api/account_sessions`
  - The Account Session object: `https://docs.stripe.com/api/account_sessions/object`
  - Create an Account Session: `https://docs.stripe.com/api/account_sessions/create`
- Application Fees: `https://docs.stripe.com/api/application_fees`
  - The Application Fee object: `https://docs.stripe.com/api/application_fees/object`
  - Retrieve an application fee: `https://docs.stripe.com/api/application_fees/retrieve`
  - List all application fees: `https://docs.stripe.com/api/application_fees/list`
- Application Fee Refunds: `https://docs.stripe.com/api/fee_refunds`
  - The Application Fee Refund object: `https://docs.stripe.com/api/fee_refunds/object`
  - Create an application fee refund: `https://docs.stripe.com/api/fee_refunds/create`
  - Update an application fee refund: `https://docs.stripe.com/api/fee_refunds/update`
  - Retrieve an application fee refund: `https://docs.stripe.com/api/fee_refunds/retrieve`
  - List all application fee refunds: `https://docs.stripe.com/api/fee_refunds/list`
- Capabilities: `https://docs.stripe.com/api/capabilities`
  - The Capability object: `https://docs.stripe.com/api/capabilities/object`
  - Update an Account Capability: `https://docs.stripe.com/api/capabilities/update`
  - Retrieve an Account Capability: `https://docs.stripe.com/api/capabilities/retrieve`
  - List all account capabilities: `https://docs.stripe.com/api/capabilities/list`
- Country Specs: `https://docs.stripe.com/api/country_specs`
  - The Country Spec object: `https://docs.stripe.com/api/country_specs/object`
  - Retrieve a Country Spec: `https://docs.stripe.com/api/country_specs/retrieve`
  - List Country Specs: `https://docs.stripe.com/api/country_specs/list`
- Balance Settings: `https://docs.stripe.com/api/balance-settings`
  - The Balance Setting object: `https://docs.stripe.com/api/balance-settings/object`
  - Update balance settings: `https://docs.stripe.com/api/balance-settings/update`
  - Retrieve balance settings: `https://docs.stripe.com/api/balance-settings/retrieve`
- External Bank Accounts: `https://docs.stripe.com/api/external_accounts`
  - The External Bank Account object: `https://docs.stripe.com/api/external_account_bank_accounts/object`
  - Create a bank account: `https://docs.stripe.com/api/external_account_bank_accounts/create`
  - Update a bank account: `https://docs.stripe.com/api/external_account_bank_accounts/update`
  - Retrieve a bank account: `https://docs.stripe.com/api/external_account_bank_accounts/retrieve`
  - List all bank accounts: `https://docs.stripe.com/api/external_account_bank_accounts/list`
  - Delete a bank account: `https://docs.stripe.com/api/external_account_bank_accounts/delete`
- External Account Cards: `https://docs.stripe.com/api/external_account_cards`
  - The External Account Card object: `https://docs.stripe.com/api/external_account_cards/object`
  - Create a card: `https://docs.stripe.com/api/external_account_cards/create`
  - Update a card: `https://docs.stripe.com/api/external_account_cards/update`
  - Retrieve a card: `https://docs.stripe.com/api/external_account_cards/retrieve`
  - List all cards: `https://docs.stripe.com/api/external_account_cards/list`
  - Delete a card: `https://docs.stripe.com/api/external_account_cards/delete`
- Persons: `https://docs.stripe.com/api/persons`
  - The Person object: `https://docs.stripe.com/api/persons/object`
  - Create a person: `https://docs.stripe.com/api/persons/create`
  - Update a person: `https://docs.stripe.com/api/persons/update`
  - Retrieve a person: `https://docs.stripe.com/api/persons/retrieve`
  - List all persons: `https://docs.stripe.com/api/persons/list`
  - Delete a person: `https://docs.stripe.com/api/persons/delete`
- Top-ups: `https://docs.stripe.com/api/topups`
  - The Top-up object: `https://docs.stripe.com/api/topups/object`
  - Create a top-up: `https://docs.stripe.com/api/topups/create`
  - Update a top-up: `https://docs.stripe.com/api/topups/update`
  - Retrieve a top-up: `https://docs.stripe.com/api/topups/retrieve`
  - List all top-ups: `https://docs.stripe.com/api/topups/list`
  - Cancel a top-up: `https://docs.stripe.com/api/topups/cancel`
- Transfers: `https://docs.stripe.com/api/transfers`
  - The Transfer object: `https://docs.stripe.com/api/transfers/object`
  - Create a transfer: `https://docs.stripe.com/api/transfers/create`
  - Update a transfer: `https://docs.stripe.com/api/transfers/update`
  - Retrieve a transfer: `https://docs.stripe.com/api/transfers/retrieve`
  - List all transfers: `https://docs.stripe.com/api/transfers/list`
- Transfer Reversals: `https://docs.stripe.com/api/transfer_reversals`
  - The Transfer Reversal object: `https://docs.stripe.com/api/transfer_reversals/object`
  - Create a transfer reversal: `https://docs.stripe.com/api/transfer_reversals/create`
  - Update a reversal: `https://docs.stripe.com/api/transfer_reversals/update`
  - Retrieve a reversal: `https://docs.stripe.com/api/transfer_reversals/retrieve`
  - List all reversals: `https://docs.stripe.com/api/transfer_reversals/list`
- Secrets: `https://docs.stripe.com/api/secret_management`
  - The Secret object: `https://docs.stripe.com/api/apps/secret_store/secret_resource`
  - List secrets: `https://docs.stripe.com/api/apps/secret_store/list`
  - Delete a Secret: `https://docs.stripe.com/api/apps/secret_store/delete`
  - Find a Secret: `https://docs.stripe.com/api/apps/secret_store/find`
  - Set a Secret: `https://docs.stripe.com/api/apps/secret_store/set`
- App Installs: `https://docs.stripe.com/api/apps/installs`
  - The App Install object: `https://docs.stripe.com/api/apps/installs/object`
  - Create an app install: `https://docs.stripe.com/api/apps/installs/create`
  - Update an app install: `https://docs.stripe.com/api/apps/installs/update`
  - Retrieve an app install: `https://docs.stripe.com/api/apps/installs/retrieve`
  - List all app installs: `https://docs.stripe.com/api/apps/installs/list`
  - Uninstall an app install: `https://docs.stripe.com/api/apps/installs/uninstall`

#### Group 14: Reserves [collapsed by default]
- Overview: `https://docs.stripe.com/api/reserves`
- Reserve Holds: `https://docs.stripe.com/api/reserve/hold`
  - The ReserveHold object: `https://docs.stripe.com/api/reserve/hold/object`
  - Create a ReserveHold: `https://docs.stripe.com/api/reserve/hold/create`
  - Update a ReserveHold: `https://docs.stripe.com/api/reserve/hold/update`
  - Retrieve a ReserveHold: `https://docs.stripe.com/api/reserve/hold/retrieve`
  - List ReserveHolds: `https://docs.stripe.com/api/reserve/hold/list`
- Reserve Plans: `https://docs.stripe.com/api/reserve/plan`
  - The ReservePlan object: `https://docs.stripe.com/api/reserve/plan/object`
  - Create a ReservePlan: `https://docs.stripe.com/api/reserve/plan/create`
  - Update a ReservePlan: `https://docs.stripe.com/api/reserve/plan/update`
  - Retrieve a ReservePlan: `https://docs.stripe.com/api/reserve/plan/retrieve`
  - List ReservePlans: `https://docs.stripe.com/api/reserve/plan/list`
  - Disable a ReservePlan: `https://docs.stripe.com/api/reserve/plan/disable`
- Reserve Releases: `https://docs.stripe.com/api/reserve/release`
  - The ReserveRelease object: `https://docs.stripe.com/api/reserve/release/object`
  - Create a ReserveRelease: `https://docs.stripe.com/api/reserve/release/create`
  - Update a ReserveRelease: `https://docs.stripe.com/api/reserve/release/update`
  - Retrieve a ReserveRelease: `https://docs.stripe.com/api/reserve/release/retrieve`
  - List ReserveReleases: `https://docs.stripe.com/api/reserve/release/list`

#### Group 15: Fraud [collapsed by default]
- Early Fraud Warnings: `https://docs.stripe.com/api/radar/early_fraud_warnings`
  - The Early Fraud Warning object: `https://docs.stripe.com/api/radar/early_fraud_warnings/object`
  - Retrieve an early fraud warning: `https://docs.stripe.com/api/radar/early_fraud_warnings/retrieve`
  - List all early fraud warnings: `https://docs.stripe.com/api/radar/early_fraud_warnings/list`
- Reviews: `https://docs.stripe.com/api/radar/reviews`
  - The Review object: `https://docs.stripe.com/api/radar/reviews/object`
  - Retrieve a review: `https://docs.stripe.com/api/radar/reviews/retrieve`
  - List all open reviews: `https://docs.stripe.com/api/radar/reviews/list`
  - Approve a review: `https://docs.stripe.com/api/radar/reviews/approve`
- Value Lists: `https://docs.stripe.com/api/radar/value_lists`
  - The Value List object: `https://docs.stripe.com/api/radar/value_lists/object`
  - Create a value list: `https://docs.stripe.com/api/radar/value_lists/create`
  - Update a value list: `https://docs.stripe.com/api/radar/value_lists/update`
  - Retrieve a value list: `https://docs.stripe.com/api/radar/value_lists/retrieve`
  - List all value lists: `https://docs.stripe.com/api/radar/value_lists/list`
  - Delete a value list: `https://docs.stripe.com/api/radar/value_lists/delete`
- Value List Items: `https://docs.stripe.com/api/radar/value_list_items`
  - The Value List Item object: `https://docs.stripe.com/api/radar/value_list_items/object`
  - Create a value list item: `https://docs.stripe.com/api/radar/value_list_items/create`
  - Retrieve a value list item: `https://docs.stripe.com/api/radar/value_list_items/retrieve`
  - List all value list items: `https://docs.stripe.com/api/radar/value_list_items/list`
  - Delete a value list item: `https://docs.stripe.com/api/radar/value_list_items/delete`

#### Group 16: Issuing [collapsed by default]
- Authorizations: `https://docs.stripe.com/api/issuing/authorizations`
  - The Authorization object: `https://docs.stripe.com/api/issuing/authorizations/object`
  - Update an authorization: `https://docs.stripe.com/api/issuing/authorizations/update`
  - Retrieve an authorization: `https://docs.stripe.com/api/issuing/authorizations/retrieve`
  - List all authorizations: `https://docs.stripe.com/api/issuing/authorizations/list`
  - Approve an authorization: `https://docs.stripe.com/api/issuing/authorizations/approve`
  - Decline an authorization: `https://docs.stripe.com/api/issuing/authorizations/decline`
  - Create a test-mode authorization: `https://docs.stripe.com/api/issuing/authorizations/test_mode_create`
  - Capture a test-mode authorization: `https://docs.stripe.com/api/issuing/authorizations/test_mode_capture`
  - Expire a test-mode authorization: `https://docs.stripe.com/api/issuing/authorizations/test_mode_expire`
  - Finalize a test-mode authorization's amount: `https://docs.stripe.com/api/issuing/authorizations/test_mode_finalize_amount`
  - Increment a test-mode authorization: `https://docs.stripe.com/api/issuing/authorizations/test_mode_increment`
  - Respond to fraud challenge: `https://docs.stripe.com/api/issuing/authorizations/respond_to_fraud_challenges`
  - Reverse a test-mode authorization: `https://docs.stripe.com/api/issuing/authorizations/test_mode_reverse`
- Cardholders: `https://docs.stripe.com/api/issuing/cardholders`
  - The Cardholder object: `https://docs.stripe.com/api/issuing/cardholders/object`
  - Create a cardholder: `https://docs.stripe.com/api/issuing/cardholders/create`
  - Update a cardholder: `https://docs.stripe.com/api/issuing/cardholders/update`
  - Retrieve a cardholder: `https://docs.stripe.com/api/issuing/cardholders/retrieve`
  - List all cardholders: `https://docs.stripe.com/api/issuing/cardholders/list`
- Cards: `https://docs.stripe.com/api/issuing/cards`
  - The Card object: `https://docs.stripe.com/api/issuing/cards/object`
  - Create a card: `https://docs.stripe.com/api/issuing/cards/create`
  - Update a card: `https://docs.stripe.com/api/issuing/cards/update`
  - Retrieve a card: `https://docs.stripe.com/api/issuing/cards/retrieve`
  - List all cards: `https://docs.stripe.com/api/issuing/cards/list`
  - Deliver a testmode card: `https://docs.stripe.com/api/issuing/cards/test_mode_deliver`
  - Fail a testmode card: `https://docs.stripe.com/api/issuing/cards/test_mode_fail`
  - Return a testmode card: `https://docs.stripe.com/api/issuing/cards/test_mode_return`
  - Ship a testmode card: `https://docs.stripe.com/api/issuing/cards/test_mode_ship`
  - Submit a testmode card: `https://docs.stripe.com/api/issuing/cards/test_mode_submit`
- Disputes: `https://docs.stripe.com/api/issuing/disputes`
  - The Dispute object: `https://docs.stripe.com/api/issuing/disputes/object`
  - Create a dispute: `https://docs.stripe.com/api/issuing/disputes/create`
  - Update a dispute: `https://docs.stripe.com/api/issuing/disputes/update`
  - Retrieve a dispute: `https://docs.stripe.com/api/issuing/disputes/retrieve`
  - List all disputes: `https://docs.stripe.com/api/issuing/disputes/list`
  - Submit a dispute: `https://docs.stripe.com/api/issuing/dispute/submit`
- Funding Instructions: `https://docs.stripe.com/api/issuing/funding_instructions`
  - The Funding Instruction object: `https://docs.stripe.com/api/issuing/funding_instructions/object`
  - Create funding instructions: `https://docs.stripe.com/api/issuing/funding_instructions/create`
  - List all funding instructions: `https://docs.stripe.com/api/issuing/funding_instructions/list`
  - Simulate a top up: `https://docs.stripe.com/api/issuing/funding_instructions/fund`
- Personalization Designs: `https://docs.stripe.com/api/issuing/personalization_designs`
  - The Personalization Design object: `https://docs.stripe.com/api/issuing/personalization_designs/object`
  - Create a personalization design: `https://docs.stripe.com/api/issuing/personalization_designs/create`
  - Update a personalization design: `https://docs.stripe.com/api/issuing/personalization_designs/update`
  - Retrieve a personalization design: `https://docs.stripe.com/api/issuing/personalization_designs/retrieve`
  - List all personalization designs: `https://docs.stripe.com/api/issuing/personalization_designs/list`
  - Activate a testmode personalization design: `https://docs.stripe.com/api/issuing/personalization_designs/activate_testmode`
  - Deactivate a testmode personalization design: `https://docs.stripe.com/api/issuing/personalization_designs/deactivate_testmode`
  - Reject a testmode personalization design: `https://docs.stripe.com/api/issuing/personalization_designs/reject_testmode`
- Physical Bundles: `https://docs.stripe.com/api/issuing/physical_bundles`
  - The Physical Bundle object: `https://docs.stripe.com/api/issuing/physical_bundles/object`
  - Retrieve a physical bundle: `https://docs.stripe.com/api/issuing/physical_bundles/retrieve`
  - List all physical bundles: `https://docs.stripe.com/api/issuing/physical_bundles/list`
- Tokens: `https://docs.stripe.com/api/issuing/tokens`
  - The Token object: `https://docs.stripe.com/api/issuing/tokens/object`
  - Update a token status: `https://docs.stripe.com/api/issuing/tokens/update`
  - Retrieve an issuing token: `https://docs.stripe.com/api/issuing/tokens/retrieve`
  - List all issuing tokens for card: `https://docs.stripe.com/api/issuing/tokens/list`
- Transactions: `https://docs.stripe.com/api/issuing/transactions`
  - The Transaction object: `https://docs.stripe.com/api/issuing/transactions/object`
  - Update a transaction: `https://docs.stripe.com/api/issuing/transactions/update`
  - Retrieve a transaction: `https://docs.stripe.com/api/issuing/transactions/retrieve`
  - List all transactions: `https://docs.stripe.com/api/issuing/transactions/list`
  - Create a test-mode force capture: `https://docs.stripe.com/api/issuing/transactions/test_mode_create_force_capture`
  - Create a test-mode unlinked refund: `https://docs.stripe.com/api/issuing/transactions/test_mode_create_unlinked_refund`
  - Refund a test-mode transaction: `https://docs.stripe.com/api/issuing/transactions/test_mode_refund`

#### Group 17: Terminal [collapsed by default]
- Connection Tokens: `https://docs.stripe.com/api/terminal/connection_tokens`
  - The Connection Token object: `https://docs.stripe.com/api/terminal/connection_tokens/object`
  - Create a Connection Token: `https://docs.stripe.com/api/terminal/connection_tokens/create`
- Locations: `https://docs.stripe.com/api/terminal/locations`
  - The Location object: `https://docs.stripe.com/api/terminal/locations/object`
  - Create a Location: `https://docs.stripe.com/api/terminal/locations/create`
  - Update a Location: `https://docs.stripe.com/api/terminal/locations/update`
  - Retrieve a Location: `https://docs.stripe.com/api/terminal/locations/retrieve`
  - List all Locations: `https://docs.stripe.com/api/terminal/locations/list`
  - Delete a Location: `https://docs.stripe.com/api/terminal/locations/delete`
- Readers: `https://docs.stripe.com/api/terminal/readers`
  - The Reader object: `https://docs.stripe.com/api/terminal/readers/object`
  - Create a Reader: `https://docs.stripe.com/api/terminal/readers/create`
  - Update a Reader: `https://docs.stripe.com/api/terminal/readers/update`
  - Retrieve a Reader: `https://docs.stripe.com/api/terminal/readers/retrieve`
  - List all Readers: `https://docs.stripe.com/api/terminal/readers/list`
  - Delete a Reader: `https://docs.stripe.com/api/terminal/readers/delete`
  - Activate a Gift Card on a Reader: `https://docs.stripe.com/api/terminal/readers/activate_gift_card`
  - Cancel the current reader action: `https://docs.stripe.com/api/terminal/readers/cancel_action`
  - Cashout a Gift Card on a Reader: `https://docs.stripe.com/api/terminal/readers/cashout_gift_card`
  - Check a Gift Card Balance on a Reader: `https://docs.stripe.com/api/terminal/readers/check_gift_card_balance`
  - Collect inputs using a Reader: `https://docs.stripe.com/api/terminal/readers/collect_inputs`
  - Confirm a PaymentIntent on the Reader: `https://docs.stripe.com/api/terminal/readers/confirm_payment_intent`
  - Hand off a PaymentIntent to a Reader and collect card details: `https://docs.stripe.com/api/terminal/readers/collect_payment_method`
  - Hand-off a PaymentIntent to a Reader: `https://docs.stripe.com/api/terminal/readers/process_payment_intent`
  - Hand-off a SetupIntent to a Reader: `https://docs.stripe.com/api/terminal/readers/process_setup_intent`
  - Print content on a reader: `https://docs.stripe.com/api/terminal/readers/print_content`
  - Refund a Charge or a PaymentIntent in-person: `https://docs.stripe.com/api/terminal/readers/refund_payment`
  - Reload a Gift Card on a Reader: `https://docs.stripe.com/api/terminal/readers/reload_gift_card`
  - Set reader display: `https://docs.stripe.com/api/terminal/readers/set_reader_display`
  - Simulate a successful input collection: `https://docs.stripe.com/api/terminal/readers/succeed_input_collection`
  - Simulate an input collection timeout: `https://docs.stripe.com/api/terminal/readers/timeout_input_collection`
  - Simulate presenting a payment method: `https://docs.stripe.com/api/terminal/readers/present_payment_method`
- Terminal Hardware Orders: `https://docs.stripe.com/api/terminal/hardware_orders`
  - The TerminalHardwareOrder object: `https://docs.stripe.com/api/terminal/hardware_orders/object`
  - Create a Terminal Hardware Order: `https://docs.stripe.com/api/terminal/hardware_orders/create`
  - Retrieve a Terminal Hardware Order: `https://docs.stripe.com/api/terminal/hardware_orders/retrieve`
  - List all Terminal Hardware Orders: `https://docs.stripe.com/api/terminal/hardware_orders/list`
  - Cancel a Terminal Hardware Order: `https://docs.stripe.com/api/terminal/hardware_orders/cancel`
  - Preview a Terminal Hardware Order: `https://docs.stripe.com/api/terminal/hardware_orders/preview`
  - Test helper: Mark a Terminal Hardware Order as Delivered: `https://docs.stripe.com/api/terminal/hardware_orders/test_mode_deliver`
  - Test helper: Mark a Terminal Hardware Order as Ready To Ship: `https://docs.stripe.com/api/terminal/hardware_orders/test_mode_mark_ready_to_ship`
  - Test helper: Mark a Terminal Hardware Order as Shipped: `https://docs.stripe.com/api/terminal/hardware_orders/test_mode_ship`
  - Test helper: Mark a Terminal Hardware Order as Undeliverable: `https://docs.stripe.com/api/terminal/hardware_orders/test_mode_mark_undeliverable`
- Terminal Hardware Products: `https://docs.stripe.com/api/terminal/hardware_products`
  - The TerminalHardwareProduct object: `https://docs.stripe.com/api/terminal/hardware_products/object`
  - Retrieve a Terminal Hardware Product: `https://docs.stripe.com/api/terminal/hardware_products/retrieve`
  - List all Terminal Hardware Products: `https://docs.stripe.com/api/terminal/hardware_products/list`
- Terminal Hardware SKUs: `https://docs.stripe.com/api/terminal/hardware_skus`
  - The Terminal Hardware SKU object: `https://docs.stripe.com/api/terminal/hardware_skus/object`
  - Retrieve an available Terminal Hardware SKU: `https://docs.stripe.com/api/terminal/hardware_skus/retrieve`
  - List all Terminal Hardware SKUs: `https://docs.stripe.com/api/terminal/hardware_skus/list`
- Terminal Hardware Shipping Methods: `https://docs.stripe.com/api/terminal/hardware_shipping_methods`
  - The Terminal Hardware Shipping Method object: `https://docs.stripe.com/api/terminal/hardware_shipping_methods/object`
  - Retrieve a Terminal Hardware Shipping Method: `https://docs.stripe.com/api/terminal/hardware_shipping_methods/retrieve`
  - List all Terminal Hardware Shipping Methods: `https://docs.stripe.com/api/terminal/hardware_shipping_methods/list`
- Configurations: `https://docs.stripe.com/api/terminal/configuration`
  - The Configuration object: `https://docs.stripe.com/api/terminal/configuration/object`
  - Create a Configuration: `https://docs.stripe.com/api/terminal/configuration/create`
  - Update a Configuration: `https://docs.stripe.com/api/terminal/configuration/update`
  - Retrieve a Configuration: `https://docs.stripe.com/api/terminal/configuration/retrieve`
  - List all Configurations: `https://docs.stripe.com/api/terminal/configuration/list`
  - Delete a Configuration: `https://docs.stripe.com/api/terminal/configuration/delete`
- Onboarding Links: `https://docs.stripe.com/api/terminal/onboarding-link`
  - The Onboarding Link object: `https://docs.stripe.com/api/terminal/onboarding-link/object`
  - Create an Onboarding Link: `https://docs.stripe.com/api/terminal/onboarding-link/create`

#### Group 18: Treasury for Platforms [collapsed by default]
- Financial Accounts: `https://docs.stripe.com/api/treasury/financial_accounts`
  - The FinancialAccount object: `https://docs.stripe.com/api/treasury/financial_accounts/object`
  - Create a FinancialAccount: `https://docs.stripe.com/api/treasury/financial_accounts/create`
  - Update a FinancialAccount: `https://docs.stripe.com/api/treasury/financial_accounts/update`
  - Retrieve a FinancialAccount: `https://docs.stripe.com/api/treasury/financial_accounts/retrieve`
  - List all FinancialAccounts: `https://docs.stripe.com/api/treasury/financial_accounts/list`
- Financial Account Features: `https://docs.stripe.com/api/treasury/financial_account_features`
  - The FinancialAccount Feature object: `https://docs.stripe.com/api/treasury/financial_account_features/object`
  - Update FinancialAccount Features: `https://docs.stripe.com/api/treasury/financial_account_features/update`
  - Retrieve FinancialAccount Features: `https://docs.stripe.com/api/treasury/financial_account_features/retrieve`
- Transactions: `https://docs.stripe.com/api/treasury/transactions`
  - The Transaction object: `https://docs.stripe.com/api/treasury/transactions/object`
  - Retrieve a Transaction: `https://docs.stripe.com/api/treasury/transactions/retrieve`
  - List all Transactions: `https://docs.stripe.com/api/treasury/transactions/list`
- Transaction Entries: `https://docs.stripe.com/api/treasury/transaction_entries`
  - The TransactionEntry object: `https://docs.stripe.com/api/treasury/transaction_entries/object`
  - Retrieve a TransactionEntry: `https://docs.stripe.com/api/treasury/transaction_entries/retrieve`
  - List all TransactionEntries: `https://docs.stripe.com/api/treasury/transaction_entries/list`
- Outbound Transfers: `https://docs.stripe.com/api/treasury/outbound_transfers`
  - The OutboundTransfer object: `https://docs.stripe.com/api/treasury/outbound_transfers/object`
  - Create an OutboundTransfer: `https://docs.stripe.com/api/treasury/outbound_transfers/create`
  - Retrieve an OutboundTransfer: `https://docs.stripe.com/api/treasury/outbound_transfers/retrieve`
  - List all OutboundTransfers: `https://docs.stripe.com/api/treasury/outbound_transfers/list`
  - Cancel an OutboundTransfer: `https://docs.stripe.com/api/treasury/outbound_transfers/cancel`
  - Test mode: Fail an OutboundTransfer: `https://docs.stripe.com/api/treasury/outbound_transfers/test_mode_fail`
  - Test mode: Post an OutboundTransfer: `https://docs.stripe.com/api/treasury/outbound_transfers/test_mode_post`
  - Test mode: Return an OutboundTransfer: `https://docs.stripe.com/api/treasury/outbound_transfers/test_mode_return`
  - Test mode: Update an OutboundTransfer: `https://docs.stripe.com/api/treasury/outbound_transfers/test_mode_update`
- Outbound Payments: `https://docs.stripe.com/api/treasury/outbound_payments`
  - The Outbound Payment object: `https://docs.stripe.com/api/treasury/outbound_payments/object`
  - Create an OutboundPayment: `https://docs.stripe.com/api/treasury/outbound_payments/create`
  - Retrieve an OutboundPayment: `https://docs.stripe.com/api/treasury/outbound_payments/retrieve`
  - List all OutboundPayments: `https://docs.stripe.com/api/treasury/outbound_payments/list`
  - Cancel an OutboundPayment: `https://docs.stripe.com/api/treasury/outbound_payments/cancel`
  - Test mode: Fail an OutboundPayment: `https://docs.stripe.com/api/treasury/outbound_payments/test_mode_fail`
  - Test mode: Post an OutboundPayment: `https://docs.stripe.com/api/treasury/outbound_payments/test_mode_post`
  - Test mode: Return an OutboundPayment: `https://docs.stripe.com/api/treasury/outbound_payments/test_mode_return`
  - Test mode: Update an OutboundPayment: `https://docs.stripe.com/api/treasury/outbound_payments/test_mode_update`
- Inbound Transfers: `https://docs.stripe.com/api/treasury/inbound_transfers`
  - The InboundTransfer object: `https://docs.stripe.com/api/treasury/inbound_transfers/object`
  - Create an InboundTransfer: `https://docs.stripe.com/api/treasury/inbound_transfers/create`
  - Retrieve an InboundTransfer: `https://docs.stripe.com/api/treasury/inbound_transfers/retrieve`
  - List all InboundTransfers: `https://docs.stripe.com/api/treasury/inbound_transfers/list`
  - Cancel an InboundTransfer: `https://docs.stripe.com/api/treasury/inbound_transfers/cancel`
  - Test mode: Fail an InboundTransfer: `https://docs.stripe.com/api/treasury/inbound_transfers/test_mode_fail`
  - Test mode: Return an InboundTransfer: `https://docs.stripe.com/api/treasury/inbound_transfers/test_mode_return`
  - Test mode: Succeed an InboundTransfer: `https://docs.stripe.com/api/treasury/inbound_transfers/test_mode_succeed`
- Received Credits: `https://docs.stripe.com/api/treasury/received_credits`
  - The ReceivedCredit object: `https://docs.stripe.com/api/treasury/received_credits/object`
  - Retrieve a ReceivedCredit: `https://docs.stripe.com/api/treasury/received_credits/retrieve`
  - List all ReceivedCredits: `https://docs.stripe.com/api/treasury/received_credits/list`
  - Test mode: Create a ReceivedCredit: `https://docs.stripe.com/api/treasury/received_credits/test_mode_create`
- Received Debits: `https://docs.stripe.com/api/treasury/received_debits`
  - The ReceivedDebit object: `https://docs.stripe.com/api/treasury/received_debits/object`
  - Retrieve a ReceivedDebit: `https://docs.stripe.com/api/treasury/received_debits/retrieve`
  - List all ReceivedDebits: `https://docs.stripe.com/api/treasury/received_debits/list`
  - Test mode: Create a ReceivedDebit: `https://docs.stripe.com/api/treasury/received_debits/test_mode_create`
- Credit Reversals: `https://docs.stripe.com/api/treasury/credit_reversals`
  - The CreditReversal object: `https://docs.stripe.com/api/treasury/credit_reversals/object`
  - Create a CreditReversal: `https://docs.stripe.com/api/treasury/credit_reversals/create`
  - Retrieve a CreditReversal: `https://docs.stripe.com/api/treasury/credit_reversals/retrieve`
  - List all CreditReversals: `https://docs.stripe.com/api/treasury/credit_reversals/list`
- Debit Reversals: `https://docs.stripe.com/api/treasury/debit_reversals`
  - The DebitReversal object: `https://docs.stripe.com/api/treasury/debit_reversals/object`
  - Create a DebitReversal: `https://docs.stripe.com/api/treasury/debit_reversals/create`
  - Retrieve a DebitReversal: `https://docs.stripe.com/api/treasury/debit_reversals/retrieve`
  - List all DebitReversals: `https://docs.stripe.com/api/treasury/debit_reversals/list`

#### Group 19: Payment Records [collapsed by default]
- Payment Records: `https://docs.stripe.com/api/payment-record`
  - The Payment Record object: `https://docs.stripe.com/api/payment-record/object`
  - Retrieve a Payment Record: `https://docs.stripe.com/api/payment-record/retrieve`
  - List Payment Records: `https://docs.stripe.com/api/payment-record/list`
  - Report a payment: `https://docs.stripe.com/api/payment-record/report`
  - Report a payment attempt: `https://docs.stripe.com/api/payment-record/report-payment-attempt/report`
  - Report a refund: `https://docs.stripe.com/api/payment-record/report-refund/report`
  - Report payment attempt canceled: `https://docs.stripe.com/api/payment-record/report-payment-attempt-canceled/report`
  - Report payment attempt failed: `https://docs.stripe.com/api/payment-record/report-payment-attempt-failed/report`
  - Report payment attempt guaranteed: `https://docs.stripe.com/api/payment-record/report-payment-attempt-guaranteed/report`
  - Report payment attempt informational: `https://docs.stripe.com/api/payment-record/report-payment-attempt-informational/report`
- Payment Attempt Records: `https://docs.stripe.com/api/payment-attempt-record`
  - The Payment Attempt Record object: `https://docs.stripe.com/api/payment-attempt-record/object`
  - Retrieve a Payment Attempt Record: `https://docs.stripe.com/api/payment-attempt-record/retrieve`
  - List Payment Attempt Records: `https://docs.stripe.com/api/payment-attempt-record/list`

#### Group 20: Account Evaluation [collapsed by default]
- Customer Evaluations: `https://docs.stripe.com/api/radar/customer-evaluation`
  - The Customer Evaluation object: `https://docs.stripe.com/api/radar/customer-evaluation/object`
  - Create a customer evaluation: `https://docs.stripe.com/api/radar/customer-evaluation/create`
  - Report an event on a customer evaluation: `https://docs.stripe.com/api/radar/customer-evaluation/report`

#### Group 21: Entitlements [collapsed by default]
- Features: `https://docs.stripe.com/api/entitlements/feature`
  - The Feature object: `https://docs.stripe.com/api/entitlements/feature/object`
  - Create a feature: `https://docs.stripe.com/api/entitlements/feature/create`
  - List all features: `https://docs.stripe.com/api/entitlements/feature/list`
  - Updates a feature: `https://docs.stripe.com/api/entitlements/feature/updates`
- Product Features: `https://docs.stripe.com/api/product-feature`
  - The ProductFeature object: `https://docs.stripe.com/api/product-feature/object`
  - List all features attached to a product: `https://docs.stripe.com/api/product-feature/list`
  - Attach a feature to a product: `https://docs.stripe.com/api/product-feature/attach`
  - Remove a feature from a product: `https://docs.stripe.com/api/product-feature/remove`
- Active Entitlements: `https://docs.stripe.com/api/entitlements/active-entitlement`
  - The Active Entitlement object: `https://docs.stripe.com/api/entitlements/active-entitlement/object`
  - Retrieve an active entitlement: `https://docs.stripe.com/api/entitlements/active-entitlement/retrieve`
  - List all active entitlements: `https://docs.stripe.com/api/entitlements/active-entitlement/list`

#### Group 22: Sigma [collapsed by default]
- Scheduled Queries: `https://docs.stripe.com/api/sigma/scheduled_queries`
  - The Scheduled Query object: `https://docs.stripe.com/api/sigma/scheduled_queries/object`
  - Retrieve a scheduled query run: `https://docs.stripe.com/api/sigma/scheduled_queries/retrieve`
  - List all scheduled query runs: `https://docs.stripe.com/api/sigma/scheduled_queries/list`

#### Group 23: Reporting [collapsed by default]
- Report Runs: `https://docs.stripe.com/api/reporting/report_run`
  - The Report Run object: `https://docs.stripe.com/api/reporting/report_run/object`
  - Create a Report Run: `https://docs.stripe.com/api/reporting/report_run/create`
  - Retrieve a Report Run: `https://docs.stripe.com/api/reporting/report_run/retrieve`
  - List all Report Runs: `https://docs.stripe.com/api/reporting/report_run/list`
- Report Types: `https://docs.stripe.com/api/reporting/report_type`
  - The Report Type object: `https://docs.stripe.com/api/reporting/report_type/object`
  - Retrieve a Report Type: `https://docs.stripe.com/api/reporting/report_type/retrieve`
  - List all Report Types: `https://docs.stripe.com/api/reporting/report_type/list`

#### Group 24: Financial Connections [collapsed by default]
- Accounts: `https://docs.stripe.com/api/financial_connections/accounts`
  - The Account object: `https://docs.stripe.com/api/financial_connections/accounts/object`
  - Retrieve an Account: `https://docs.stripe.com/api/financial_connections/accounts/retrieve`
  - List Accounts: `https://docs.stripe.com/api/financial_connections/accounts/list`
  - Disconnect an Account: `https://docs.stripe.com/api/financial_connections/accounts/disconnect`
  - Refresh Account data: `https://docs.stripe.com/api/financial_connections/accounts/refresh`
  - Subscribe to data refreshes for an Account: `https://docs.stripe.com/api/financial_connections/accounts/subscribe`
  - Unsubscribe from data refreshes for an Account: `https://docs.stripe.com/api/financial_connections/accounts/unsubscribe`
- Account Owners: `https://docs.stripe.com/api/financial_connections/ownership`
  - The Account Owner object: `https://docs.stripe.com/api/financial_connections/ownership/owner-object`
  - The Account Ownership object: `https://docs.stripe.com/api/financial_connections/ownership/object`
  - List Account Owners: `https://docs.stripe.com/api/financial_connections/ownership/list`
- Authorizations: `https://docs.stripe.com/api/financial_connections/authorizations`
  - The Authorization object: `https://docs.stripe.com/api/financial_connections/authorizations/object`
  - Retrieve an Authorization: `https://docs.stripe.com/api/financial_connections/authorizations/retrieve`
- Sessions: `https://docs.stripe.com/api/financial_connections/sessions`
  - The Session object: `https://docs.stripe.com/api/financial_connections/sessions/object`
  - Create a Session: `https://docs.stripe.com/api/financial_connections/sessions/create`
  - Retrieve a Session: `https://docs.stripe.com/api/financial_connections/sessions/retrieve`
- Transactions: `https://docs.stripe.com/api/financial_connections/transactions`
  - The Transaction object: `https://docs.stripe.com/api/financial_connections/transactions/object`
  - Retrieve a Transaction: `https://docs.stripe.com/api/financial_connections/transaction/retrieve`
  - List Transactions: `https://docs.stripe.com/api/financial_connections/transactions/list`

#### Group 25: Tax [collapsed by default]
- Tax Calculations: `https://docs.stripe.com/api/tax/calculations`
  - The Tax Calculation object: `https://docs.stripe.com/api/tax/calculations/object`
  - The Tax Calculation Line Item object: `https://docs.stripe.com/api/tax/calculations/line_items/object`
  - Create a Calculation: `https://docs.stripe.com/api/tax/calculations/create`
  - Retrieve a Calculation: `https://docs.stripe.com/api/tax/calculations/retrieve`
  - Retrieve a Calculation's line items: `https://docs.stripe.com/api/tax/calculations/line_items`
- Tax Registrations: `https://docs.stripe.com/api/tax/registrations`
  - The Tax Registration object: `https://docs.stripe.com/api/tax/registrations/object`
  - Create a registration: `https://docs.stripe.com/api/tax/registrations/create`
  - Update a registration: `https://docs.stripe.com/api/tax/registrations/update`
  - Retrieve a registration: `https://docs.stripe.com/api/tax/registrations/retrieve`
  - List registrations: `https://docs.stripe.com/api/tax/registrations/all`
- Tax Transactions: `https://docs.stripe.com/api/tax/transactions`
  - The Tax Transaction object: `https://docs.stripe.com/api/tax/transactions/object`
  - The Tax Transaction Line Item object: `https://docs.stripe.com/api/tax/transactions/line_items/object`
  - Create a Transaction from a Calculation: `https://docs.stripe.com/api/tax/transactions/create_from_calculation`
  - Create a reversal Transaction: `https://docs.stripe.com/api/tax/transactions/create_reversal`
  - Retrieve a Transaction: `https://docs.stripe.com/api/tax/transactions/retrieve`
  - Retrieve a Transaction's line items: `https://docs.stripe.com/api/tax/transactions/line_items`
- Tax Settings: `https://docs.stripe.com/api/tax/settings`
  - The Tax Setting object: `https://docs.stripe.com/api/tax/settings/object`
  - Update settings: `https://docs.stripe.com/api/tax/settings/update`
  - Retrieve settings: `https://docs.stripe.com/api/tax/settings/retrieve`
- Tax Associations: `https://docs.stripe.com/api/tax/associations`
  - The Tax Association object: `https://docs.stripe.com/api/tax/associations/object`
  - Find a Tax Association: `https://docs.stripe.com/api/tax/associations/find`
- Tax Locations: `https://docs.stripe.com/api/tax/location`
  - The Tax location object: `https://docs.stripe.com/api/tax/location/object`
  - Create a tax location: `https://docs.stripe.com/api/tax/location/create`
  - Retrieve a tax location: `https://docs.stripe.com/api/tax/location/retrieve`
  - List tax locations: `https://docs.stripe.com/api/tax/location/list`

#### Group 26: Identity [collapsed by default]
- Verification Sessions: `https://docs.stripe.com/api/identity/verification_sessions`
  - The VerificationSession object: `https://docs.stripe.com/api/identity/verification_sessions/object`
  - Create a VerificationSession: `https://docs.stripe.com/api/identity/verification_sessions/create`
  - Update a VerificationSession: `https://docs.stripe.com/api/identity/verification_sessions/update`
  - Retrieve a VerificationSession: `https://docs.stripe.com/api/identity/verification_sessions/retrieve`
  - List VerificationSessions: `https://docs.stripe.com/api/identity/verification_sessions/list`
  - Cancel a VerificationSession: `https://docs.stripe.com/api/identity/verification_sessions/cancel`
  - Redact a VerificationSession: `https://docs.stripe.com/api/identity/verification_sessions/redact`
- Verification Reports: `https://docs.stripe.com/api/identity/verification_reports`
  - The VerificationReport object: `https://docs.stripe.com/api/identity/verification_reports/object`
  - Retrieve a VerificationReport: `https://docs.stripe.com/api/identity/verification_reports/retrieve`
  - List VerificationReports: `https://docs.stripe.com/api/identity/verification_reports/list`

#### Group 27: Crypto [collapsed by default]
- Crypto Onramp Sessions: `https://docs.stripe.com/api/crypto/onramp_sessions`
  - The Crypto Onramp Session object: `https://docs.stripe.com/api/crypto/onramp_sessions/object`
  - Create a CryptoOnrampSession: `https://docs.stripe.com/api/crypto/onramp_sessions/create`
  - Retrieve a CryptoOnrampSession: `https://docs.stripe.com/api/crypto/onramp_sessions/retrieve`
  - List CryptoOnrampSessions: `https://docs.stripe.com/api/crypto/onramp_sessions/list`
  - Checkout a CryptoOnrampSession: `https://docs.stripe.com/api/crypto/onramp_sessions/checkout`
  - Refresh an executable quote: `https://docs.stripe.com/api/crypto/onramp_sessions/quote`
- Crypto Onramp Quotes: `https://docs.stripe.com/api/crypto/onramp_quotes`
  - The Crypto Onramp Quote object: `https://docs.stripe.com/api/crypto/onramp_quotes/object`
  - Retrieve CryptoOnrampQuotes: `https://docs.stripe.com/api/crypto/onramp_quotes/retrieve`
- Crypto Customers: `https://docs.stripe.com/api/crypto/customers`
  - The Crypto Customer object: `https://docs.stripe.com/api/crypto/customers/object`
  - Retrieve a Crypto Customer: `https://docs.stripe.com/api/crypto/customers/retrieve`
- Crypto Consumer Wallets: `https://docs.stripe.com/api/crypto/consumer_wallets`
  - The Crypto Consumer Wallet object: `https://docs.stripe.com/api/crypto/consumer_wallets/object`
  - List Consumer Wallets: `https://docs.stripe.com/api/crypto/consumer_wallets/list`
- Crypto Payment Tokens: `https://docs.stripe.com/api/crypto/payment_tokens`
  - The Crypto Payment Token object: `https://docs.stripe.com/api/crypto/payment_tokens/object`
  - List Crypto Customer Payment Tokens: `https://docs.stripe.com/api/crypto/payment_tokens/list`
  - Delete a Crypto Customer Payment Token: `https://docs.stripe.com/api/crypto/payment_tokens/delete`
- Crypto Onramp Transaction Limits: `https://docs.stripe.com/api/crypto/onramp_transaction_limits`
  - The Crypto Onramp Transaction Limit object: `https://docs.stripe.com/api/crypto/onramp_transaction_limits/object`
  - Retrieve Onramp Transaction Limits: `https://docs.stripe.com/api/crypto/onramp_transaction_limits/retrieve`
- Crypto Deposit Addresses: `https://docs.stripe.com/api/crypto/deposit-address`
  - The Crypto Deposit Address object: `https://docs.stripe.com/api/crypto/deposit-address/object`
  - Create a Crypto Deposit Address: `https://docs.stripe.com/api/crypto/deposit-address/create`
  - Retrieve a Crypto Deposit Address: `https://docs.stripe.com/api/crypto/deposit-address/retrieve`
  - List Crypto Deposit Addresses: `https://docs.stripe.com/api/crypto/deposit-address/list`

#### Group 28: Climate [collapsed by default]
- Climate Orders: `https://docs.stripe.com/api/climate/order`
  - The Climate order object: `https://docs.stripe.com/api/climate/order/object`
  - Create an order: `https://docs.stripe.com/api/climate/order/create`
  - Update an order: `https://docs.stripe.com/api/climate/order/update`
  - Retrieve an order: `https://docs.stripe.com/api/climate/order/retrieve`
  - List orders: `https://docs.stripe.com/api/climate/order/list`
  - Cancel an order: `https://docs.stripe.com/api/climate/order/cancel`
- Climate Products: `https://docs.stripe.com/api/climate/product`
  - The Climate product object: `https://docs.stripe.com/api/climate/product/object`
  - Retrieve a product: `https://docs.stripe.com/api/climate/product/retrieve`
  - List products: `https://docs.stripe.com/api/climate/product/list`
- Climate Suppliers: `https://docs.stripe.com/api/climate/supplier`
  - The Climate supplier object: `https://docs.stripe.com/api/climate/supplier/object`
  - Retrieve a supplier: `https://docs.stripe.com/api/climate/supplier/retrieve`
  - List suppliers: `https://docs.stripe.com/api/climate/supplier/list`

#### Group 29: Tax Reporting [collapsed by default]
- Tax Forms: `https://docs.stripe.com/api/tax_reporting/forms`
  - The Tax form object: `https://docs.stripe.com/api/tax_reporting/forms/object`
  - Retrieve a tax form: `https://docs.stripe.com/api/tax_reporting/forms/retrieve`
  - List all tax forms: `https://docs.stripe.com/api/tax_reporting/forms/list`
  - Download tax form PDF: `https://docs.stripe.com/api/tax_reporting/forms/pdf`

#### Group 30: Forwarding [collapsed by default]
- Forwarding Requests: `https://docs.stripe.com/api/forwarding/request`
  - The ForwardingRequest object: `https://docs.stripe.com/api/forwarding/request/object`
  - Create a ForwardingRequest: `https://docs.stripe.com/api/forwarding/forwarding_requests/create`
  - Retrieve a ForwardingRequest: `https://docs.stripe.com/api/forwarding/forwarding_requests/retrieve`
  - List all ForwardingRequests: `https://docs.stripe.com/api/forwarding/forwarding_requests/list`

#### Group 31: Privacy [collapsed by default]
- Redaction Jobs: `https://docs.stripe.com/api/privacy/redaction-job`
  - The Redaction Job object: `https://docs.stripe.com/api/privacy/redaction-job/object`
  - Create a redaction job: `https://docs.stripe.com/api/privacy/redaction-job/create`
  - Update a redaction job: `https://docs.stripe.com/api/privacy/redaction-job/update`
  - Retrieve a redaction job: `https://docs.stripe.com/api/privacy/redaction-job/retrieve`
  - List all redaction jobs: `https://docs.stripe.com/api/privacy/redaction-job/list`
  - Cancel a redaction job: `https://docs.stripe.com/api/privacy/redaction-job/cancel`
  - Run a redaction job: `https://docs.stripe.com/api/privacy/redaction-job/run`
  - Validate a redaction job: `https://docs.stripe.com/api/privacy/redaction-job/validate`
- Redaction Job Validation Errors: `https://docs.stripe.com/api/privacy/redaction-job-validation-error`
  - The Redaction Job Validation Error object: `https://docs.stripe.com/api/privacy/redaction-job-validation-error/object`
  - List all validation errors: `https://docs.stripe.com/api/privacy/redaction-job-validation-error/list`

#### Group 32: Webhooks [collapsed by default]
- Webhook Endpoints: `https://docs.stripe.com/api/webhook_endpoints`
  - The Webhook Endpoint object: `https://docs.stripe.com/api/webhook_endpoints/object`
  - Create a webhook endpoint: `https://docs.stripe.com/api/webhook_endpoints/create`
  - Update a webhook endpoint: `https://docs.stripe.com/api/webhook_endpoints/update`
  - Retrieve a webhook endpoint: `https://docs.stripe.com/api/webhook_endpoints/retrieve`
  - List all webhook endpoints: `https://docs.stripe.com/api/webhook_endpoints/list`
  - Delete a webhook endpoint: `https://docs.stripe.com/api/webhook_endpoints/delete`

#### Unrendered Placeholder Groups in `/api` JSON (`0` SSR DOM occurrences)
Present in `window.__INITIAL_STATE__.navigation.products`, each with `1` placeholder link to `https://docs.stripe.com/api`:
1. `Provisioning`
2. `Extend`
3. `Signals`
4. `Data`
5. `Analytics`

---

### 3.3 SDK & CLI References: Navigation Placement, Structure & Differences vs. HTTP API Reference

#### Navigation Placement
- **Top Nav `APIs & SDKs` Popover**: Trigger button `APIs & SDKs` (`role="button" aria-haspopup="true" aria-expanded="false"`) sits in the top-right header on product docs (`https://docs.stripe.com/sdks`, `https://docs.stripe.com/development`). Link definitions verified in `docs.7aaf1e9816fcd6d9b3ee.js`: Group 1 (`API` -> `/api`, `Stripe.js` -> `/js`, `CLI` -> `/cli`) and Group 2 (`iOS` -> `https://stripe.dev/stripe-ios/docs`, `Android` -> `https://stripe.dev/stripe-android`, `React Native` -> `https://stripe.dev/stripe-react-native`). Dynamic runtime popover DOM interaction: `NOT VERIFIED`.
- **Topic Nav & Hub**: `Developer resources` (`https://docs.stripe.com/development`) -> **`Stripe SDKs`** (`https://docs.stripe.com/sdks`; `/libraries` redirects to `/sdks`). `/sdks` groups links under 7 headings: `Server-side SDKs`, `Web SDKs`, `Mobile SDKs`, `Community SDKs`, `Stripe versioning`, `Stripe OpenAPI specification`, `Infrastructure as code`.
- **Standalone Legacy App (`/js`, `/cli`) vs. Main Markdoc Docs**: `https://docs.stripe.com/js` and `https://docs.stripe.com/cli` run on `docs-legacy-reference-statics-srv` with a dark-chrome sidebar, `Search-searchbar`, and **no** global `docs.stripe.com` topic header. Their conceptual overviews/guides stay in main Markdoc docs (`/sdks/stripejs-esmodule`, `/sdks/stripejs-react`, `/payments/elements` [note `/elements` redirects here], `/stripe-cli`).
- **Terminal JS SDK Reference (`https://docs.stripe.com/terminal/references/api/js-sdk`)**: Lives inside the **Payments** product sidebar (`Payments -> In-person payments -> Custom integration -> References -> JavaScript API reference`). *(Note: `/terminal/references/api/javascript-sdk` returns HTTP 404.)*
- **External Generated Native & GitHub Destinations**: Mobile & Terminal native SDKs link out from `/sdks` and `/terminal/payments/setup-integration` to `https://stripe.dev/stripe-terminal-ios/docs/index.html`, `https://stripe.dev/stripe-terminal-android/`, `https://stripe.dev/stripe-terminal-react-native/`, and `https://stripe.dev/stripe-terminal-java/`, while server-side SDKs link to GitHub (`https://github.com/stripe/stripe-node`, `https://github.com/stripe/stripe-python`).

#### Reference-by-Reference Organization & Differences vs. HTTP `/api`

| Surface | URL(s) | Engine / Chrome | Verbatim Sidebar / Group Organization | Key Differences vs. HTTP `/api` |
| :--- | :--- | :--- | :--- | :--- |
| **`stripe-node` & `stripe-python`** | `https://docs.stripe.com/sdks/server-side`<br>`https://docs.stripe.com/api?lang=node`<br>`https://docs.stripe.com/api?lang=python`<br>`https://raw.githubusercontent.com/stripe/stripe-node/master/README.md`<br>`https://raw.githubusercontent.com/stripe/stripe-python/master/README.md` | Markdoc conventions guide + `/api` `?lang=` switcher + GitHub | Single-column Markdoc page with `13` sections: `Installation and setup`, `Send API requests` (Create/Update/Delete/Retrieve/List/Search), `Access the API response`, `Expanding responses`, `Retrieve the request ID`, `Set additional request options`, `Error handling`, `Undocumented params and fields`, `Source code`, `StripeClient`, `Public and private preview versions` | **No separate per-method SDK reference exists on `docs.stripe.com`.** Both GitHub READMEs redirect back to `/api`. Uses `CodeTabGroup` on `/sdks/server-side`, `?lang=` persistence in `prefs.lang` on `/api`, `<CodingWord>` phrasing (`dictionary` vs `object`, `raise` vs `throw`), and v1 `__resources` vs `__services` (`StripeClient`) toggles (`stripe-python` v8 requires `StripeClient` for future/v2 endpoints). IDE types/docstrings live in GitHub packages. |
| **`Stripe.js` & `Elements` Reference** | `https://docs.stripe.com/js`<br>`https://docs.stripe.com/js/elements_object/create_payment_element`<br>`https://docs.stripe.com/payments/elements` (guides; `/elements` redirects here) | Legacy reference app (`docs-legacy-reference-statics-srv`); `298` empty `<section class="method">` SSR stubs hydrated via `APIDocs.load(window.INITIAL_STATE)` (**runtime rendering `NOT VERIFIED`**) | **18 verbatim groups, 298 sections (`44 generic`, `214 method`, `40 object`)**: `Setting up`, `The Elements object`, `The Element`, `Embedded Checkout`, `Checkout`, `React Stripe.js`, `Payment Intents`, `Setup Intents`, `The Payment Request object`, `Confirmation Tokens`, `Payment Methods`, `Tokens`, `Identity`, `Issuing`, `Financial Connections`, `Retrieve card networks`, `Appendix`, `Deprecated` | Organized around **client runtime JS objects, factory methods, Promise results, and DOM event listeners** rather than HTTP verbs/routes. Elements methods/options/events live **inside `/js`** under `The Elements object` (`elements.update`, `fetchUpdates`, `submit`) and `The Element` (`Payment Element`, `Express Checkout Element`, `Contact Details Element`, `Address Element`, `Tax ID Element`, `Issuing Elements`, `Other Elements` + `mount`, `on`, `update`, `destroy`, `blur`, `clear`, `focus`, `collapse`). `method` JSON uses `signature: {object_name, method_name, args}`, `returns` (Promise resolving to `{resultKey}` or `{error}`), and `request.snippets: {js, es_next}` (no `curl` or server tabs). Events reuse `method` schema with `method_name: "on"`. |
| **`React Stripe.js`** | `https://docs.stripe.com/sdks/stripejs-react` | Standard Markdoc + `PageSelector` (`Elements` vs `Advanced integration` / Checkout) | Component & Hook sections (e.g., `CheckoutElementsProvider`, `Calling imperative Element methods`) | Documents React Provider components, JSX Element components, TypeScript hook signatures (`useCheckoutElements(): CheckoutValue`, `useElements(): Elements \| null`), imperative ref forwarding, and `<Table>` prop lists. |
| **`Stripe CLI`** | `https://docs.stripe.com/cli`<br>`https://docs.stripe.com/stripe-cli` (landing overview, `toc: false`) | Legacy reference app (`docs-legacy-reference-statics-srv`); `63` empty `<section class="method">` SSR stubs hydrated via `APIDocs.load(window.INITIAL_STATE)` (**runtime rendering `NOT VERIFIED`**) | **9 verbatim groups, 63 sections (`15 generic`, `48 command`)**: `Getting started`, `Docs`, `Events`, `Resources & HTTP`, `Additional Commands`, `Stripe Projects`, `Stripe pay`, `Stripe Tools`, `Further Information` | Structured by **developer workflow & CLI subcommand families** (`listen`, `trigger`, `logs tail`, `get`/`post`/`delete`, `fixtures`, `projects init`, `search`/`operations`). Replaces `signature` + `returns` with `command` (CLI invocation syntax), `table_content` split into `'Arguments'` vs `'Flags'` (with optional nested `subspec_title`/`subspec`), terminal `snippets`, and optional `callout`. |
| **`Terminal JS SDK`** | `https://docs.stripe.com/terminal/references/api/js-sdk` (`/javascript-sdk` -> 404) | Markdoc single-column + right TOC | Under `Payments -> In-person payments -> Custom integration -> References`: `H2: API methods`, `H3` signatures (`StripeTerminal.create([options])`, `discoverReaders([options])`, `connectReader(reader, connectOptions)`, `collectPaymentMethod(request, options)`, `processPayment(paymentIntent, options)`) | Signature heading -> 1-paragraph purpose -> `<Table type="reference">` (`Option` \| `Description`) -> `Returns a Promise...` outcome bullets -> optional `<Callout type="note">`. Almost no inline code blocks (`5` `<CodeBlock>`s page-wide). |
| **Native Terminal SDKs (`iOS`, `Android`, `React Native`, `Java`)** | `https://stripe.dev/stripe-terminal-ios/docs/index.html`<br>`https://stripe.dev/stripe-terminal-ios/docs/Classes/SCPTerminal.html`<br>`https://stripe.dev/stripe-terminal-android/`<br>`https://stripe.dev/stripe-terminal-android/core/com.stripe.stripeterminal/-terminal/index.html`<br>`https://stripe.dev/stripe-terminal-react-native/api-reference/index.html`<br>`https://stripe.dev/stripe-terminal-react-native/api-reference/functions/useStripeTerminal.html`<br>`https://stripe.dev/stripe-terminal-java/` | External static generators on `stripe.dev`: **Jazzy** (iOS), **Dokka** (Android & Java v1.0.0-b18), **TypeDoc** (React Native) | iOS: `Classes`, `Protocols`, `Enums`, `Constants`<br>Android/Java: module/package/class tree<br>React Native: TypeScript hooks/types/modules | Exposes **language-native types, delegates/listeners, callbacks, and SDK-managed state machines** directly from compiler/doc comments rather than REST resource prose. |

---
## 4. Sidebar Language Rules

### 4.1 Quantitative Sidebar Language Analysis (2,089 Non-Date Items)
Measured across all `5` fetched product topic trees (`Get started`, `Payments`, `Revenue`, `Embedded finance/Connect`, `Developer resources`), excluding `hidden`/`hiddenFromNav` items and `99` historical `YYYY-MM-DD` changelog date links = **2,089 non-date visible items**:

| Tier | Count | Word Length (Mean / Median / p90 / Max) | Char Length (Mean / Median / p90 / Max) | Grammar Mix & Capitalization |
| :--- | :--- | :--- | :--- | :--- |
| **`area`** | `23` (+ `2` unheaded top groups) | `1.78` / — / — / `3` | `13.57` / — / — / — | `91.3%` domain nouns; `8.7%` imperative verbs (`Start building`, `Extend Stripe`). `91.3%` sentence case. |
| **`section`** | `122` | `2.36` / — / — / `6` | `16.66` / — / — / — | `59.0%` product/feature nouns; `30.3%` imperative verb-first; `5.7%` literal `Overview`; `4.1%` `How <X> works`; `0.8%` `Quickstarts`. `74.6%` sentence case. |
| **sub-`heading` (`type: heading`)** | `85` (`70` d1, `15` d2) | `2.11` / — / — / `7` | `14.99` / — / — / — | `74.1%` noun/phase dividers (`Invoice lifecycle`); `25.9%` verb-first task dividers (`Manage readers`). `92.9%` sentence case. |
| **child `link`** | `1,859` (`721` d1, `774` d2, `335` d3, `28` d4, `1` d5) | `3.17` / — / — / `10` | `21.72` / — / — / — | `42.5%` imperative verb-first; `54.9%` entity/method/feature nouns; `1.9%` `How <X> works`; `0.6%` `Quickstart`. `74.9%` sentence case. |
| **Overall** | **`2,089`** | **`3.07` / `3` / `5` / `10`** | **`21.06` / `19` / `36` / `68`** | Remaining mid-label capitals are almost exclusively branded Stripe products (`Checkout`, `Elements`, `Payment Element`, `Link`, `Radar`, `Workbench`, `Dashboard`), third-party brands, or acronyms (`API`, `CLI`, `SSO`, `ACH`). Rare Title Case leaks exist (e.g., `Asynchronous Capture` at `https://docs.stripe.com/payments/payment-intents/asynchronous-capture`). |

- **Items per group**:
  - `section`s per `area` (`n = 25` groups): min `1`, max `10`, mean `4.88`, median `4`.
  - Top-level children per expandable `section` (`n = 81`): min `1`, max `71`, mean `9.77`, median `6`. Sections above `~10–12` children insert `d1`/`d2` non-clickable `[HDG]` dividers averaging `4.77` links per sub-heading (median `4.0`, `n = 70`).
- **Where `"Overview"` sits**:
  1. Auto-injected at position `0` of every topic sidebar (`Overview` -> topic root, e.g., `https://docs.stripe.com/payments`, `https://docs.stripe.com/revenue`).
  2. Literal `"Overview"` as the first `section` of multi-section product areas (`Online payments -> Overview` -> `https://docs.stripe.com/payments/online-payments`; `Billing -> Overview` -> `https://docs.stripe.com/billing`). Exception: `Stripe Connect` uses `How Connect works` (`https://docs.stripe.com/connect/how-connect-works`) instead.
  3. Inside expandable product `section`s, the section title itself links to the overview page (e.g., `Invoicing` -> `https://docs.stripe.com/invoicing`), and child #1 (or #2 after `Get started`/`Quickstart`) is `How <X> works` (e.g., `How Invoicing works` -> `https://docs.stripe.com/invoicing/overview`).

---

### 4.2 Twenty-Two Concrete Sidebar & Reference Language Rules (AI-Executable)

1. **Use Sentence Case Everywhere Except Branded Nouns & Acronyms.** Capitalize only the first word, official product/component names (`Checkout`, `Payment Element`, `Dashboard`, `Connect`, `Link`, `Radar`), third-party brands, and acronyms (`API`, `CLI`, `SSO`, `ACH`).
   - *Verbatim examples*: `"Customize look and feel"` (`https://docs.stripe.com/payments/checkout/customization`), `"Manage connected accounts with the Dashboard"` (`https://docs.stripe.com/connect/dashboard`). *(Avoid legacy leaks like `"Asynchronous Capture"` at `https://docs.stripe.com/payments/payment-intents/asynchronous-capture`.)*
2. **Keep Area Group Headers (`[AREA]`) to 1–3 Noun Words.** Name `[AREA]` dividers as broad domain nouns (mean `1.78` words), reserving verbs only for explicit action-journey areas (`Start building`, `Extend Stripe`).
   - *Verbatim examples*: `"Online payments"`, `"Payment operations"` (`https://docs.stripe.com/payments`), `"Customer management"` (`https://docs.stripe.com/billing`).
3. **Enforce Strict Label Length Budgets on Sections and Child Links.** Cap `[SEC]` labels at `1–4` words (hard max `6` words / `~40` chars) and child links at `2–5` words (observed p90 `5` words / `36` chars; hard max `10` words / `~60` chars) so items never wrap into 3+ lines.
   - *Verbatim examples*: Section `"Use Payment Links"` (`https://docs.stripe.com/payment-links`), `"Revenue recovery"` (`https://docs.stripe.com/billing/revenue-recovery`); link `"Schedule invoice finalization"` (`https://docs.stripe.com/invoicing/scheduled-finalization`).
4. **Write How-To Guides as Imperative Verb-First Phrases (`<Verb> <object>`).** Start procedural task leaves with plain active verbs (`Accept`, `Build`, `Create`, `Customize`, `Collect`, `Modify`, `Pause`, `Cancel`, `Send`, `Set`, `Test`, `Migrate`).
   - *Verbatim examples*: `"Accept a payment"` (`https://docs.stripe.com/payments/accept-a-payment`), `"Modify subscriptions"` (`https://docs.stripe.com/billing/subscriptions/change`).
5. **Use Noun Phrases for Entities, Payment Methods, Reports, and Concepts.** Do not force artificial verbs onto catalogs, hardware, UI components, or conceptual specs.
   - *Verbatim examples*: `"Hosted invoice page"` (`https://docs.stripe.com/invoicing/hosted-invoice-page`), `"Payment Element"` (`https://docs.stripe.com/payments/payment-element`), `"Card declines"` (`https://docs.stripe.com/declines/card`).
6. **Name Conceptual Architecture Guides `"How <product/concept> works"`.** Place conceptual system-explanation pages directly under a product section using the exact `How <X> works` frame rather than `"Introduction"` or `"Architecture"`.
   - *Verbatim examples*: `"How Checkout works"` (`https://docs.stripe.com/payments/checkout/how-checkout-works`), `"How subscriptions work"` (`https://docs.stripe.com/billing/subscriptions/overview`), `"How events work"` (`https://docs.stripe.com/events/how-events-work`).
7. **Reserve Literal `"Overview"` for Root Landing Nodes Only — Never Repeat It Inside Child Subtrees.** Use `"Overview"` at position `0` of a topic or position `1` of an `[AREA]`, and use the section click target + `"How <X> works"` inside expandable sections instead.
   - *Verbatim examples*: `Billing -> Overview` (`https://docs.stripe.com/billing`), `In-person payments -> Overview` (`https://docs.stripe.com/terminal`), paired with `Invoicing -> How Invoicing works` (`https://docs.stripe.com/invoicing/overview`).
8. **Name Hands-On Starter Guides `"Quickstart"` (or `"API quickstart"`) and Place Them First Under `Get started`.** Use `"Quickstart"` consistently across sections rather than varying between `"Tutorial"`, `"Walkthrough"`, and `"Hello world"`.
   - *Verbatim examples*: `Subscriptions -> Get started -> Quickstart` (`https://docs.stripe.com/billing/quickstart`), `Invoicing -> API quickstart` (`https://docs.stripe.com/invoicing/integration/quickstart`).
9. **Compress Sidebar Labels Independently of Page H1 Titles.** Shorten or re-frame a sidebar label relative to the target page's full `<h1>` to maximize scannability in context.
   - *Verbatim examples*: Sidebar `"Use Payment Links"` links to H1 `"Accept payments online without writing code"` (`https://docs.stripe.com/payment-links`); sidebar `"Customize look and feel"` links to H1 `"Customize Checkout"` (`https://docs.stripe.com/payments/checkout/customization`).
10. **Drop Product Name Prefixes Inside That Product's Own Subtree.** Once inside a section like `Invoicing`, `Checkout`, or `Subscriptions`, omit `"Stripe"` and omit repeating the parent noun when unambiguous.
    - *Verbatim examples*: Under `Build a payments page` (Checkout): `"Customize look and feel"` (`https://docs.stripe.com/payments/checkout/customization`), `"Fulfill orders"` (`https://docs.stripe.com/checkout/fulfillment`); under `Subscriptions`: `"Cancel subscriptions"` (`https://docs.stripe.com/billing/subscriptions/cancel`), `"Apply coupons"` (`https://docs.stripe.com/billing/subscriptions/coupons`).
11. **Group Sibling Sections at ~3–6 Items per Area (Max 10).** Split topics into labeled `[AREA]` blocks whenever top-level sections exceed `~8–10` items (observed mean `4.88`, median `4`).
    - *Verbatim example*: `Payments` splits into `6` areas of `1–9` sections including `Online payments` (`8`), `Payment operations` (`9`), and `Beyond payments` (`4`) (`https://docs.stripe.com/payments`).
12. **Insert Non-Clickable Sub-Headings (`type: heading`) When a Section Exceeds ~10–12 Items.** Chunk links around `3–6` per sub-heading (observed mean `4.77`, median `4.0`) using phase or lifecycle nouns.
    - *Verbatim example*: `Invoicing` chunks `37` direct children under `"Invoice lifecycle"` (`7`), `"Invoice customers"` (`4`), `"Invoice payments"` (`6`), `"Invoice customization"` (`4`), `"Global invoicing"` (`3`), and `"Other invoicing features"` (`3`) (`https://docs.stripe.com/invoicing`).
13. **Use Non-Link Expandable Folders (`href=""`) Only When No Single Landing Page Fits a Grouping.** Leave pure organizational buckets unlinked rather than inventing thin hub pages.
    - *Verbatim examples*: `Build a payments page -> Get started` (`https://docs.stripe.com/payments/checkout`), `Stripe Connect -> Integration fundamentals` (`https://docs.stripe.com/connect`).
14. **Label Decision / Comparison Pages `"Compare <X> and <Y>"` or `"Find your use case"`.** Make branching choices explicit rather than hiding them inside `"Overview"`.
    - *Verbatim examples*: `"Compare Checkout Sessions and PaymentIntents"` (`https://docs.stripe.com/payments/checkout-sessions-and-payment-intents-comparison`), `"Find your use case"` (`https://docs.stripe.com/payments/use-cases/get-started`).
15. **Flag No-Code Paths Explicitly with `"without code"` / `"No-code"` and Isolate Legacy Paths as `"Migrate..."` or `"Older APIs"`.** Surface non-developer paths and deprecated migrations with unmistakable lexical markers.
    - *Verbatim examples*: `"Use Stripe without code"` (`https://docs.stripe.com/no-code`), `"Invoicing without code"` (`https://docs.stripe.com/invoicing/no-code-guide`), `"Migrate legacy integrations"` (`https://docs.stripe.com/payments/migrations`), `"Older APIs"` (`https://docs.stripe.com/payments/older-apis`).
16. **Separate Technical Reference Chrome from Product Topic Navigation (`hidden: true`).** Exclude `API Reference` from top-level product tabs and render a dedicated reference header with version selector (`2026-10-28.endive`), search, `Ask AI`, and a `Docs` return link.
    - *Verbatim examples*: `API Reference` (`hidden: true` in `navigation.topics` on `https://docs.stripe.com/`), dedicated `/api` shell (`https://docs.stripe.com/api`, `https://docs.stripe.com/api/customers/create`).
17. **Pin Foundational Cross-Cutting Reference Docs in an Always-Open Top Group Above Collapsible Resource Groups.** Keep global mechanics permanently expanded (no toggle chevron) while defaulting primary resource groups open and secondary/specialized groups closed.
    - *Verbatim example*: `About the API` (always open, no chevron) above `10` expanded-by-default groups (`Core Resources`, `Billing`, `Connect`, etc.) and `21` collapsed-by-default groups (`Money Management`, `Webhooks`, etc.) (`https://docs.stripe.com/api`).
18. **Enforce Strict Per-Resource Action Ordering and Omit Unsupported Verbs.** Order every API resource identically: `Overview` -> `The <Resource> object` (+ nested sub-objects) -> `Create` -> `Update` -> `Retrieve` -> `List` -> `Delete` -> custom actions / `Search` -> test helpers -> (`v2` only) `<Resource> event types`; never render stub entries for unsupported operations.
    - *Verbatim examples*: `Customers` (`https://docs.stripe.com/api/customers`), `Payment Intents` (`https://docs.stripe.com/api/payment_intents`), `Balances` (`Retrieve balance` only at `https://docs.stripe.com/api/balance`), `Accounts [v2]` (`https://docs.stripe.com/api/v2/core/accounts`).
19. **Surface API Paradigm & Version Shifts Structurally Across Labels, URLs, and Schemas.** Mark major version shifts explicitly in sidebar badges, route prefixes, section pills, and response/error blocks.
    - *Verbatim examples*: Sidebar `Accounts [v2]`, URL `/api/v2/core/accounts/...`, section badge `v2`, `Response attributes`, `Fetched attributes`, and `<ErrorList title="Error Codes">` (`https://docs.stripe.com/api/v2/core/accounts/create`, `https://docs.stripe.com/api/v2/core/accounts/list`, `https://docs.stripe.com/api/v2/core/accounts/event-types`).
20. **Bind Server SDKs onto the HTTP Reference via `?lang=`; Separate Distinct Runtime Models.** Document server-side SDKs through one cross-language conventions guide plus `?lang=` snippet/wording switching (`<CodingWord>`) on the HTTP reference, reserving separate references strictly for client JS/DOM, React, CLI, or native device runtimes.
    - *Verbatim examples*: `https://docs.stripe.com/sdks/server-side` + `https://docs.stripe.com/api?lang=node` / `?lang=python` vs. `https://docs.stripe.com/js`, `https://docs.stripe.com/sdks/stripejs-react`, `https://docs.stripe.com/cli`, `https://docs.stripe.com/terminal/references/api/js-sdk`.
21. **Apply Two-Tier Progressive Field Disclosure (`lessCommon` Split) Inside Reference Sections.** Show `~9–16` common fields alphabetically by default (with `id` & `object` at the top of Object `Attributes`) and collapse secondary fields behind `More attributes` / `More parameters` + `Expand all`.
    - *Verbatim examples*: `The Customer object` (`10` primary + `22` `lessCommon` at `https://docs.stripe.com/api/customers/object`), `Create a customer` (`9` + `13` at `https://docs.stripe.com/api/customers/create`), `Create a PaymentIntent` (`15` + `21` at `https://docs.stripe.com/api/payment_intents/create`).
22. **Treat Absence as Optional; Reserve Badges for Constraints and Embed Units, Bounds & Defaults Inline.** Never render `"Optional"` labels; render `Required` only on mandatory keys/path IDs, attach concise condition/scope badges (`required if calculating taxes`, `only when confirm=true`, `nullable`, `Expandable`, `Includable`, `Connect only`, `secret key only`, `Preview feature`), and keep length/range bounds, minor-unit rules, `(Default)` enum markers, and error triggers directly in prose.
    - *Verbatim examples*: `required if calculating taxes` on `https://docs.stripe.com/api/customers/create`; `only when confirm=true` & `(Default)` enum marker on `https://docs.stripe.com/api/payment_intents/create`; `"Limit can range between 1 and 100, and the default is 10."` on `https://docs.stripe.com/api/customers/list`.

---

## 5. Page Anatomy Templates (All 11 Required)

Every one of the `11` required Stripe documentation page archetypes is documented below with its empirical structural skeleton and verified real Stripe examples/URLs.

### 5.1 Product Overview
- **Real Stripe examples**: `https://docs.stripe.com/payments`, `https://docs.stripe.com/billing`, `https://docs.stripe.com/invoicing`, `https://docs.stripe.com/subscriptions`, `https://docs.stripe.com/connect`, `https://docs.stripe.com/payments/checkout`, `https://docs.stripe.com/payments/elements`, `https://docs.stripe.com/get-started`, `https://docs.stripe.com/development`, `https://docs.stripe.com/revenue`, `https://docs.stripe.com/radar` *(all `11` use `metadata.type = "landing-page"`, `shell_features.toc = false`, `breadcrumbs = true`, `csat = true`, `action_bar = true`; contrasted with `https://docs.stripe.com/event-destinations/overview` and `https://docs.stripe.com/testing/overview`, which use `metadata.type = null` and `toc = true`)*.
- **Template**:

```markdown
<!-- CHROME TOP (shell_features) -->
[Breadcrumbs] Home / <Topic> [/ <Parent Section>]
[H1] <Product or Topic Name>                 <!-- 1-4 words, e.g. "Billing", "Invoicing" -->
[Subtitle / Lede] <1 sentence: what the product lets you do.>
[ActionBar] [Ask about this page] | [Copy for LLM] | [View as Markdown]
[Right-hand TOC] DISABLED (toc: false — card grids serve as the visual TOC)

<!-- OPTIONAL PRE-HERO CONTEXT (rare: used on /billing; replaces Hero on /payments/elements) -->
[Paragraph(s)] <1-2 sentences positioning scope + testing/sandbox reminder if needed>

<!-- HERO BAND (<HeroSection>, present on 10/11 landing-page overviews) -->
[HeroCard]
  heading: <Action title, e.g. "Automate billing", "Create and manage invoices", "Build with Connect">
  body:    <1-2 short paragraphs: core capabilities + target user/use case>
  cta:     <Primary link label -> target quickstart/use-case finder URL>
  visual:  <Right-side product/UI illustration>

<!-- OPTIONAL DECISION / PATH SELECTOR (when product offers competing integration modes) -->
[H2] <Decision Heading, e.g. "Payment options" (/payments) or "Stripe Checkout" (/payments/checkout)>
[Option A: TabGroup] <3-5 mode tabs (e.g. Most popular | Online | In-person | Subscriptions | Invoicing),
                      each holding a 2-3 card CardGroup + optional "Learn more about X" footerLink>
[Option B: ImageGroup + Comparison Table] <3 side-by-side UI screenshots + capability matrix>

<!-- CORE BODY: 2-6 TASK/CAPABILITY CARD SECTIONS (<h2> + <CardGroup>) -->
[H2] <Task/Capability Group 1, e.g. "No-code invoicing", "Build a SaaS platform or marketplace">
[CardGroup (2-7 BlockCards, typically 3-6)]
  - [Optional Badge: Quickstart (green) | No code (gray) | Connect (cyan) | Plan/Beta]
    [Card Title -> href]   <!-- 2-6 words, sentence case -->
    <1 concise sentence explaining outcome/scope.>
  ...
  [Optional CardGroup FooterLink -> "View the <Product> API" (/docs/api/<resource>)]

[H2] <Task/Capability Group 2...>
[CardGroup ...]

<!-- OPTIONAL BOTTOM TAIL (comparison / deep-link index / community) -->
[Optional Comparison Table]    e.g. "Compare Invoicing and Payment Links" (/invoicing), "Features" (/billing)
[Optional Architecture Diagram] e.g. Checkout Sessions vs Payment Intents (/payments/elements)
[Optional Categorized Link List] e.g. "More guides" (/payments), Support/Community (/get-started, /development)

<!-- CHROME BOTTOM & HIDDEN LLM LAYER -->
[CSAT Widget] "Was this page helpful?"
[Global Footer] Support | Discord | Changelog | Contact Sales | Read llms.txt | Country & Language
[Hidden AST Layer: <PlaintextOnly>] Implementation/AI routing hints omitted from browser DOM, served to Markdown/LLM readers.
```

---

### 5.2 Quickstart
Stripe uses **two distinct variants** (both set `breadcrumbs: False` and scope strictly to one runnable end-to-end path).
- **Real Stripe examples**:
  - *Pattern A (Interactive Split-Pane Integration Builder)*: `https://docs.stripe.com/checkout/quickstart`, `https://docs.stripe.com/payments/quickstart`, `https://docs.stripe.com/billing/quickstart`, `https://docs.stripe.com/webhooks/quickstart` *(Note: interactive split-pane DOM is client-JS-rendered -> `NOT VERIFIED` visually; full step prose and file trees verified in `__INITIAL_STATE__.article.content` and `.md`.)*
  - *Pattern B (Standard Prose Quickstart)*: `https://docs.stripe.com/invoicing/integration/quickstart` (`breadcrumbs: False`, `action_bar: False`, `force_toc_skeleton: True`, SSR-rendered `Content-article`), `https://docs.stripe.com/get-started/development-environment?lang=node`.
- **Template**:

```markdown
<!-- PATTERN A: INTERACTIVE SPLIT-PANE QUICKSTART -->
[H1] <Quickstart Title> + [Variant Sub-H1]
[Lede] <1-2 sentences: what you'll build + optional no-code / Checkout Studio alternative link>

[2-Pane Interactive Builder (Client-JS DOM: NOT VERIFIED visually)]
  ├── LEFT WALKTHROUGH PANE
  │     ├── Setup step: Install SDK (<TabGroup> per package manager: `npm | GitHub`, `pip | GitHub`, etc.) + API key pointer
  │     ├── Sequential build steps (`### Create a ...`, `### Handle ...`, `### Run the application`, `### Try it out`):
  │     │     1-3 sentence instructions synced to files in right pane
  │     ├── Milestone marker (`## Congratulations!`): optional post-quickstart feature toggles (`Customize...`, `Automate tax...`)
  │     └── Next steps (`## Next steps`): linked H4 cards/list to deeper feature guides
  └── RIGHT LIVE CODE PANE
        ├── Multi-file server project (`Node`, `Ruby`, `Python`, `PHP`, `.NET`, `Go`, `Java`)
        ├── Client files (`HTML`, `React`)
        └── Download project button

<!-- PATTERN B: STANDARD PROSE QUICKSTART -->
[H1] <Quickstart Title>
[Subtitle] <1-line subtitle, e.g. "Build a sample Invoicing integration.">
[Summary] <2-sentence goal summary> + [Optional `## What you learn` 4-bullet takeaways (/get-started/development-environment?lang=node)] + [Optional agent setup widget]
[Right-hand "On this page" TOC] (<div data-testid="toc-skeleton"> in SSR; links JS-populated: NOT VERIFIED visually)

[H2] Before you begin
  - Install SDK / CLI + initialize client with secret key

[2-4 Sequential Task H2s] (`## Create Products, Prices, and Customers`, `## Create and send the invoice`)
  - Action H3 steps with inline `curl` / SDK code blocks + sample JSON responses

[H2] Next steps / See also
[CSAT Widget]
```

---

### 5.3 Guide
- **Real Stripe examples**: `https://docs.stripe.com/payments/accept-a-payment` (multi-variant sequential integration guide, inspected `?payment-ui=checkout&ui=stripe-hosted`, `?payment-ui=checkout&ui=embedded-page`, `?payment-ui=elements&api-integration=checkout`), `https://docs.stripe.com/invoicing/send-email`, `https://docs.stripe.com/invoicing/automatic-collection`, `https://docs.stripe.com/billing/revenue-recovery/customer-emails`, `https://docs.stripe.com/receipts`.
- **Template**:

```markdown
<!-- 1. CHROME -->
[Breadcrumbs] Home / <Topic> / <Guide>
[H1] <Imperative verb phrase, e.g. "Accept a payment", "Send customer emails">
[Subtitle] <1-line imperative or outcome summary, e.g. "Securely accept payments online.">
[ActionBar] [Ask about this page] | [Copy for LLM] | [View as Markdown] | [Set up agent]
[Right-hand "On this page" TOC] (Single-variant guides: `toc-skeleton` SSR, links JS-hydrated -> NOT VERIFIED visually; absent in SSR HTML on multi-variant `accept-a-payment`)

<!-- 2. OPTIONAL TOP ESCAPE HATCH & VARIANT SELECTOR (multi-path guides like /payments/accept-a-payment) -->
[Note Callout] title="Not a developer?" -> no-code / partner route
[AdvancedPageSelector] radio + sub-tab picker mutating query params (e.g. `?payment-ui=checkout&ui=stripe-hosted`)
[Variant H1 + 2-sentence lede]
[ComplexityCallout]
  left: preview image + "Try it out" link (e.g. `checkout.stripe.dev`)
  right: "Integration effort" (e.g. Low code) | "Integration type" | "UI customization"

<!-- 3. ORIENTATION & TRIAGE BLOCK -->
[Intro] 1-2 short paragraphs
[Optional Triage Matrix / Matrix List] e.g. `Use case | Guide` (5-row table on /receipts) or 10-bullet notification overview (/invoicing/send-email)

<!-- 4. PREREQUISITES -->
[H2] Before you begin (bulleted checklist, e.g. /receipts) OR Prerequisite Install `CodeTabGroup` (`Ruby`, `Python`, `PHP`, `Java`, `Node.js`, `Go`, `.NET` on /payments/accept-a-payment)

<!-- 5. CORE TASK SECTIONS (2 observed patterns) -->
[Pattern A — Sequential Integration Guide (/payments/accept-a-payment)]
  - Required collapsible numbered sections (`<div aria-expanded="true" class="Section Section--numbered">`):
    1. `<Task>` `[Client-side]` `[Server-side]` ... 4. `Test your integration` (`TabGroup`: `Cards | Wallets | Bank redirects | Bank debits | Vouchers`)
  - Collapsed optional sections (`aria-expanded="false"`): e.g. `Create products and prices` (`API | Dashboard` tabs), `Prefill customer data`, etc.
[Pattern B — Configuration / Feature Guide (/invoicing/send-email, /receipts, /billing/revenue-recovery/customer-emails)]
  - Task-oriented H2/H3 sections using inline numbered `<ol>` Dashboard steps (`1. 2. 3.`)
  - `TabGroup` (`Dashboard | API`) when both no-code and API paths exist

<!-- 6. INLINE GUARDRAILS & VISUALS -->
[Typed Callouts] `note` (default `Note` or custom title), `caution` (`Caution` or custom title e.g. `Invoice compliance`, `Regulatory compliance`), `mistake` (`Common mistake`), `public-preview`, `regional` (`Regional considerations` + country pill e.g. `IN`, `Mexico`)
[Glossary Tooltip Terms] (`Glossary-term` dotted underline in HTML; `*term* (definition)` inline in `.md`)
[Media] Screenshots (`Image`) / Video demos (`Video`, e.g. `.mp4` on /customer-emails)

<!-- 7. FOOTER -->
[Optional `## See also`] 2-5 bulleted follow-on links (present on accept-a-payment, send-email, receipts; omitted on automatic-collection, customer-emails)
[CSAT Widget] "Was this page helpful? Yes / No" + "Need help? Contact Support"
```

---

### 5.4 Concept / How-It-Works
- **Real Stripe examples**: `https://docs.stripe.com/billing/subscriptions/overview` (`How subscriptions work`), `https://docs.stripe.com/connect/how-connect-works` (`How Connect works`).
- **Template**:

```markdown
<!-- 1. CHROME -->
[Breadcrumbs] Home / <Topic> / <Title>
[H1] "How <X> works" (e.g. "How subscriptions work", "How Connect works")
[Subtitle] <1-line summary, e.g. "Manage recurring payments and subscription lifecycles.">
[ActionBar] [Ask about this page] | [Copy for LLM] | [View as Markdown] | [Set up agent]
[Right-hand "On this page" TOC] (`toc-skeleton` SSR; links JS-populated -> NOT VERIFIED visually)

<!-- 2. MENTAL MODEL INTRO -->
[Paragraphs] 1-2 short paragraphs defining what the entity/system does and contrasting it with simpler models (e.g. subscriptions vs. one-time payments)
[Optional Capability Bullets + Overview Diagram] e.g. 5-bullet capability summary + architecture diagram PNG (`connect-overview...png`)

<!-- 3. CORE MECHANICS / LIFECYCLE BREAKDOWN -->
[Option A — Chronological Lifecycle H3s] (`## Subscription lifecycle` -> Create -> Handle invoice -> Confirm payment -> Provision access -> Update -> Handle unpaid -> Cancel)
[Option B — System Elements] (`## Elements of a Connect integration`: 5 components + narrative)

<!-- 4. REFERENCE MATRICES & AVAILABILITY -->
[Tables] State/outcome mapping tables (e.g. `Status | Description`, `Payment outcome | PaymentIntent status | Invoice status | Subscription status`)
[Optional Geographic Availability / Use Cases] Country badge grid + preview countries; concrete named use cases (e.g. `SaaS platforms` w/ Squarespace, `Marketplaces` w/ Airbnb)

<!-- 5. EDGE CASES & RULES -->
[H3 Subsections] Timing delays, failure modes, and required customer actions (what happens + how to handle it)

<!-- 6. ACTIONABLE NEXT STEPS -->
[H2] See also (design -> build -> quickstart progression) OR `## Design an integration` numbered onboarding steps
[CSAT Widget]
```

---

### 5.5 Lifecycle / Business Rules
- **Real Stripe examples**: `https://docs.stripe.com/billing/subscriptions/overview`, `https://docs.stripe.com/billing/collection-method`, `https://docs.stripe.com/billing/subscriptions/cancel`, `https://docs.stripe.com/billing/invoices/subscription`, `https://docs.stripe.com/invoicing/overview`, `https://docs.stripe.com/invoicing/integration/workflow-transitions`, `https://docs.stripe.com/payments/paymentintents/lifecycle`, `https://docs.stripe.com/payments/payment-intents/verifying-status`, `https://docs.stripe.com/billing/revenue-recovery/smart-retries`, `https://docs.stripe.com/billing/subscriptions/prorations`.
- **Template**:

```markdown
<!-- 1. HEADER & SCOPE BLOCK -->
[H1] "How <entity> works" / "<Domain rule>"
[H2 Subtitle] 1 sentence starting with action verb ("Learn about...", "Manage...", "Automatically retry...")
[Lede (2-3 paragraphs)] Business purpose + what Stripe automates vs. what integrator owns
[Optional Upfront Negative Exclusions] e.g. "Stripe doesn't retry payments when:" + bullet list (/smart-retries)
[Right-hand TableOfContents] (SSR-rendered container; links JS-populated)

<!-- 2. VISUAL LIFECYCLE / STATE DIAGRAM (rare in Stripe: 1 of 7 inspected pages) -->
[Static CDN SVG `<img>`] Showing allowed status nodes and directional transitions immediately above transition matrix
  (Verified example: `invoice_states_diagram_simplified.6990197f2efb082ee5885ae3afb40fda.svg`, 787x372 on /invoicing/integration/workflow-transitions)

<!-- 3. CHRONOLOGICAL LIFECYCLE NARRATIVE OR TRANSITION MATRIX -->
[Narrative Variant] Numbered phase overview or sequential H3 phase subsections (`Create` -> `Handle` -> `Confirm` -> `Provision` -> `Update` -> `Handle failures` -> `Cancel`)
[Transition Matrix Variant] 4-column table: `Status | API Endpoint / Trigger | Emitted Webhook | End Status`

<!-- 4. STATUS CATALOG & CROSS-OBJECT MAPPING TABLES -->
[Primary Status Table] `Status | Description` (/subscriptions/overview) or `Status | Description | Possible actions` (/invoicing/overview)
[Per-Status Deep-Dive H3s] Splitting `#### Dashboard` vs `#### API` via `ContentTabs` in HTML
[Cross-Object / UI Mapping Table]
  - `Payment outcome | PaymentIntent status | Invoice status | Subscription status`
  - `State | Payment Intent | Setup Intent`
  - `PaymentIntent status | Dashboard Payment status | Description`

<!-- 5. DECISION BOUNDARIES, EXCLUSIONS & "WHAT HAPPENS WHEN..." RULES -->
[Paired Boundary Tables] `What triggers X` vs `What doesn't trigger X`, or `Scenario | ✓ true / ❌ false | Example` (/prorations)
[Configuration Branching Subsections] e.g. `Most recent invoice` vs `All invoices`; `allow_incomplete` vs `default_incomplete`; post-retry outcomes (`Cancel`, `Mark unpaid`, `Leave past-due`, `Pause`)
[Precedence / Fallback Order Table] `Priority | Payment method | API attribute` (/smart-retries, /billing/invoices/subscription)
[Inline CalloutWrapper Boxes] `Note` / `Caution` / `Warning` for compliance, edge cases, and irreversible states

<!-- 6. CONCRETE NUMERICAL, TIMELINE & CALCULATION EXAMPLES -->
[Exact Windows & Caps] e.g. `23 hours`, `~1 hour`, `72 hours`, `8 retries / 2 weeks`, `37 months`, local PM retry capability matrix
[Worked Dollar / Date Math] Summary table (`Item | Amount | Total`) + dated timelines (`April 1 -> April 11 -> April 21`) + side-by-side mode tables (`Classic` vs `Flexible`) + real `create_preview` JSON payload

<!-- 7. FOOTER -->
[See also] 3-4 cross-links (design doc, implementation guide, quickstart, transition reference)
```

---

### 5.6 API Object
- **Real Stripe examples**: `https://docs.stripe.com/api/customers/object`, `https://docs.stripe.com/api/v2/core/accounts/object`, `https://docs.stripe.com/api/v2/core/accounts/event-types` *(preceded on resource landing URL `/api/customers` by an Overview `<ApiSection>` + right-aside `<EndpointList>`)*.
- **Template**:

```text
[Section Chrome: <section id="api-section-*" class="ApiSection"> inside data-type="multi-page-reference"]
[Header: ApiSectionHeader]
  ├── H2/Title: "The <Entity> object"
  ├── Version Pill: `v1` | `v2`
  └── Action Bar: [Ask about this section] [Copy for LLM] [View as Markdown]

[2-Column Grid: ApiSectionGrid]
  ├── LEFT COLUMN (ApiSection-MainContent)
  │     ├── [Optional 1-line intro paragraph]
  │     ├── [ElementList: title="Attributes" | secondaryFieldsTitle="More attributes" (v2: "More")]
  │     │     ├── Primary Attributes (lessCommon: false, alphabetical; `id` & `object` typically first):
  │     │     │     └── <Element>
  │     │     │           ├── `field_name` (monospace)
  │     │     │           ├── `type` (`string`, `string, value is "<type>"`, `integer`, `boolean`, `timestamp`, `enum`, `object`, `array of objects`, `map`, union `A | B`)
  │     │     │           ├── Badges: (`nullable`, `Expandable`, `Includable` [v2], `retrievable with publishable key`, `Preview feature`; NO `Required` badge on object fields)
  │     │     │           ├── Description (1–3 concise sentences: identity boilerplate, formatting, unit/precision, null conditions)
  │     │     │           ├── [Optional Toggle] `Show child attributes` -> nested <Element> tree
  │     │     │           └── [Optional Block] `Possible enum values` (<EnumValuesList> -> value + 1-sentence meaning, `(Default)` prefix if applicable)
  │     │     └── Collapsible Secondary Toggle: `[More attributes]` + `[Expand all]` (reveals `lessCommon: true` attributes)
  │     └── [v2 Thin-Event Object Variant ONLY]: Second <ElementList> titled `Fetched attributes` (`changes`, `data`, `reason`)
  │
  └── RIGHT COLUMN (ApiSection-Aside -> AsideContentStack)
        └── [ApiCodeResponse Card]
              ├── Header: `THE <OBJECT> OBJECT` (uppercase monospace title)
              └── JSON Payload: realistic sample instance covering primary & nested attributes
```

---

### 5.7 API Endpoint
- **Real Stripe examples**: `https://docs.stripe.com/api/customers/create`, `https://docs.stripe.com/api/customers/update`, `https://docs.stripe.com/api/customers/retrieve`, `https://docs.stripe.com/api/customers/list`, `https://docs.stripe.com/api/customers/delete`, `https://docs.stripe.com/api/customers/search`, `https://docs.stripe.com/api/payment_intents/create`, `https://docs.stripe.com/api/v2/core/accounts/create`, `https://docs.stripe.com/api/v2/core/accounts/list`.
- **Template**:

```text
[Section Chrome: <section id="api-section-*" class="ApiSection">]
[Header: ApiSectionHeader]
  ├── H2/Title: Action phrase ("<Verb> a <resource>", e.g. "Create a customer")
  ├── Version Pill: `v1` | `v2`
  ├── Action Bar: [Ask about this section] [Copy for LLM] [View as Markdown]
  └── Monospace Endpoint Pill: `<HTTP_METHOD> <URI_PATH>` (e.g. `POST /v1/customers/{id}` or `POST /v2/core/accounts`)

[2-Column Grid: ApiSectionGrid]
  ├── LEFT COLUMN (ApiSection-MainContent)
  │     ├── [Intro Paragraph]: 1 present-tense sentence describing the operation ("Creates a new customer object.")
  │     ├── [ElementList: title="Parameters" | secondaryFieldsTitle="More parameters"] (omitted if 0 params)
  │     │     ├── Primary Parameters (lessCommon: false, alphabetical; path `id` / mandatory keys marked first)
  │     │     │     └── <Element>
  │     │     │           ├── `param_name` (monospace)
  │     │     │           ├── `type` (`string`, `integer`, `boolean`, `enum`, `object`, `array of enums`, `map`, union `A | B`)
  │     │     │           ├── Requirement / Scope Badges:
  │     │     │           │     - Mandatory: `Required`
  │     │     │           │     - Optional: NO label rendered (omission = optional)
  │     │     │           │     - Conditional/Scoped: `required if ...`, `only when confirm=true`, `Connect only`, `secret key only`, `advanced`
  │     │     │           ├── Description (meaning, units e.g. smallest currency unit, length/range bounds, cursor/default behavior)
  │     │     │           ├── [Optional Toggle] `Show child parameters` -> recursive <Element> tree
  │     │     │           └── [Optional Block] `Possible enum values` (<EnumValuesList> -> value + 1-sentence meaning, `(Default)` tag)
  │     │     └── Collapsible Secondary Toggle: `[More parameters]` + `[Expand all]` (reveals `lessCommon: true` params)
  │     │
  │     └── [Returns Block: <Returns divider={true}>]
  │           ├── Horizontal rule + "Returns" heading
  │           ├── v1 Prose (language-aware via <CodingWord>):
  │           │     - Create/Update: "Returns a <resource> object if the call succeeded... will {raise} an error." (newer endpoints: "Returns a <Resource> object.")
  │           │     - Retrieve: "Returns the <Resource> object for a valid identifier..." (notes deleted-subset rule if soft-deleted)
  │           │     - List/Search: "A {dictionary} with a `data` property that contains an array of up to `limit` <resources>..."
  │           │     - Delete: "Returns an object with a deleted parameter on success... {raises} an error."
  │           ├── v2 Response Schema (on list/typed outputs): nested `<ElementList title="Response attributes" type="response">` (`data`, `next_page_url`, `previous_page_url`)
  │           └── v2 Error List (`<ErrorList title="Error Codes">`): HTTP status badge (`400`, `404`, `429`) + monospace `code` + error trigger description
  │
  └── RIGHT COLUMN (ApiSection-Aside -> AsideContentStack)
        ├── [Top Card: ApirefCodegenSnippet]
        │     ├── 9-tab Switcher: `curl` | `CLI` | `Ruby` | `Python` | `PHP` | `Java` | `Node.js` | `Go` | `.NET` (`?lang=` URL sync)
        │     ├── Architecture Style Toggle (v1): `StripeClient` (`__services`) vs Legacy (`__resources`); (v2: `__services` + JSON `--data` only)
        │     └── Executable Request Snippet populated with realistic sample values
        └── [Bottom Card: ApiCodeResponse]
              ├── Header: `Response`
              └── Sample JSON Success Response matching endpoint output shape (object, list `{data, has_more, url}`, or `{id, object, deleted: true}`)
```

---

### 5.8 SDK Method
Stripe uses **3 distinct structural patterns** depending on SDK family (no single universal template exists across client web, React/Markdoc, and server/mobile SDKs):
- **Real Stripe examples**:
  - *Pattern 8A (Client JS Runtime Method / Event)*: `https://docs.stripe.com/js`, `https://docs.stripe.com/js/elements_object/create_payment_element`
  - *Pattern 8B (Integrated Markdoc SDK / React Reference)*: `https://docs.stripe.com/terminal/references/api/js-sdk`, `https://docs.stripe.com/sdks/stripejs-react`
  - *Pattern 8C (Server-Side & Native Mobile)*: `https://docs.stripe.com/sdks/server-side`, `https://docs.stripe.com/api?lang=node`, `https://docs.stripe.com/api?lang=python`, `https://stripe.dev/stripe-terminal-ios/docs/Classes/SCPTerminal.html`, `https://stripe.dev/stripe-terminal-android/core/com.stripe.stripeterminal/-terminal/index.html`, `https://stripe.dev/stripe-terminal-react-native/api-reference/functions/useStripeTerminal.html`, `https://stripe.dev/stripe-terminal-java/`
- **Templates**:

```text
<!-- PATTERN 8A: CLIENT JS RUNTIME METHOD / EVENT (https://docs.stripe.com/js, 2-column hash-anchored layout) -->
[Header / Signature]
  ├── Section Title: Action / Event name ("Create a Payment Element", "Update-end event")
  └── Monospace Signature: `objectName.methodName(arg1[, options])` or `element.on('event', handler)`
[Left Column]
  ├── Description: 1–3 sentences explaining browser-side behavior / DOM lifecycle
  ├── [Optional] Use Cases (`use_cases`): concrete integration triggers
  ├── Arguments / Options (`signature.args`): `name`, `validation` type, `required` / `requirement_text`, `documentation`, recursive `subspec` options (`expanded`), literal value marker (`render_as_value`) for event names
  ├── Returns (`returns`): Promise resolution contract (`Promise` resolving to `{resultKey}` or `{error}`)
  └── [Optional Callout] (`callout`): CSP, HTTPS, browser/region caveats
[Right Column]
  ├── Request Snippet (`request.snippets`): `js` (`<script>`) vs `es_next` (`import {loadStripe}`) tabs
  └── [Optional] Resolved object / callback event payload JSON

<!-- PATTERN 8B: INTEGRATED MARKDOC SDK / REACT REFERENCE (/terminal/references/api/js-sdk, /sdks/stripejs-react, single-column + right TOC) -->
[PageSelector (when multiple modes exist, e.g. React `Elements` vs `Advanced integration`)]
[H2 Domain / Component Group] ("API methods", "CheckoutElementsProvider")
  ├── [H3/H4 Signature Heading]: `discoverReaders([options])` or `useCheckoutElements(): CheckoutValue`
  ├── Description: 1-paragraph summary
  ├── [Optional CodeBlock]: Minimal JSX/TS invocation example (omitted on simple Terminal methods; Terminal JS has only 5 page-wide)
  ├── [Parameters / Props / Options Table (`<Table type="reference">`)]: `Option` | `Description` (nested dotted options, types, defaults)
  ├── [Returns Block]: "Returns a Promise that resolves to an object with the following fields:" + outcome bullets (`success` payload vs `error`)
  └── [Optional `<Callout type="note">`]

<!-- PATTERN 8C: SERVER-SIDE & NATIVE MOBILE REFERENCES -->
- Server-side (`stripe-node`, `stripe-python`): Reuses Template 5.7 (`API endpoint`) via `?lang=node` / `?lang=python` paired with one cross-language conventions guide (`https://docs.stripe.com/sdks/server-side`); source/types live on GitHub.
- Native Terminal (`iOS`, `Android`, `React Native`, `Java`): External compiler/doc-comment generated sites on `https://stripe.dev/` (Jazzy / Dokka / TypeDoc) organized by language-native Classes, Protocols/Interfaces, Hooks/Functions, and Enums.
```

---

### 5.9 Error
Stripe splits errors across a catalog/code-table page (`/error-codes`, `/declines/codes`), a centralized API error schema (`/api/errors`), conceptual triage (`/declines`, `/declines/card`), and a language-switched handler guide (`/error-handling`).
- **Real Stripe examples**: `https://docs.stripe.com/error-codes`, `https://docs.stripe.com/declines/codes`, `https://docs.stripe.com/declines`, `https://docs.stripe.com/declines/card`, `https://docs.stripe.com/error-handling?lang=node`, `https://docs.stripe.com/api/errors`.
- **Template**:

```markdown
<!-- 1. PAGE HEADER & TRIAGE CONTEXT -->
[H1] "Error codes" / "Stripe decline codes" / "Errors"
[H2 Subtitle] "Learn about..."
[Short Intro] Links to:
  (a) Dashboard inspection logs (`Workbench` -> `https://dashboard.stripe.com/workbench`)
  (b) Underlying schema/object (`/api/errors` or `Charge.outcome`)
  (c) Handling guide (`/error-handling`)
  (d) Test triggers (`/testing#declined-payments`)
[Top Aside / Blockquote Callout] Cross-routes sibling error systems (`Card decline errors` on /error-codes -> /declines/codes; `Other API errors` on /declines/codes -> /api/errors)

<!-- 2. CLASSIFICATION & ERROR ENVELOPE BLOCK (on /api/errors, /declines, /error-handling) -->
[HTTP Status Code Summary Table] `Status | Label | Meaning` (10 rows on /api/errors)
[Error Category / `type` Table] (`api_error`, `card_error`, `idempotency_error`, `invalid_request_error` on /api/errors) OR Decision Matrix (`Situation | Next action` on /error-handling)
[Error Object Attributes List] `name`, `(type, nullable)`, description + cross-links (6 primary attributes expanded, 10 behind `More / Expand all`; paired in 2-column layout with sample JSON / language-gated SDK `try/catch` handler)

<!-- 3. SEARCHABLE CODE LOOKUP TABLE(S) (on /error-codes, /declines/codes) -->
[Section H2] Split per payment rail/domain when formats diverge (`Card decline codes` vs `Local payment method decline codes`)
[Filter Input] `<input placeholder="Filter..." type="text">` embedded in `<thead>` above SSR `<tbody>` rows (live JS filtering behavior: NOT VERIFIED)
[Per-Row Anchor] `<td id="...">` (Stripe uses hyphenated `#account-closed` on /error-codes matching `error.doc_url`, vs underscored `#generic_decline` on /declines/codes)
[Audience-Specific Columns]
  - API error codes (2 cols): `Error code | Description` (includes fix link or Dashboard setting link inside description)
  - Card declines (3 cols): `Decline code | Description | Next steps` (inline `(Deprecated)` prefix + explicit customer disclosure warnings like "present as `generic_decline`")
  - LPM declines (4 cols): `Decline code | Charge outcome reason | Seller message | API error message` (includes retryability verdict)

<!-- 4. TESTING & REPRODUCTION COMPANION -->
[Test Card Tokens / Triggers] e.g. `pm_card_chargeDeclinedFraudulent` + expected error JSON / SDK output (documented on /error-handling & /declines, linked from /error-codes)
```

---

### 5.10 Webhook Event
Stripe does **not** give each event its own page (`https://docs.stripe.com/api/events/types/invoice.paid.md` -> HTTP `404`). Instead, it splits webhook documentation across a flat Event Catalog, Event Envelope Object, Curated Domain Event Tables, and Operational Delivery Guides.
- **Real Stripe examples**: `https://docs.stripe.com/api/events/types`, `https://docs.stripe.com/api/v2/core/events/event-types`, `https://docs.stripe.com/api/events/object`, `https://docs.stripe.com/api/v2/core/events/object`, `https://docs.stripe.com/billing/subscriptions/webhooks`, `https://docs.stripe.com/webhooks`, `https://docs.stripe.com/event-destinations`.
- **Template**:

```markdown
<!-- 1. CATALOG HEADER & DELIVERY CAVEATS (/api/events/types, /api/v2/core/events/event-types) -->
[H1] "Types of events" + `v1` / `v2` badge
[3-Paragraph Spec]
  - Naming convention (`resource.event`; subresource events do not emit parent events)
  - Format contract (v1 versioned snapshot vs. v2 unversioned thin event requiring API fetch)
  - Emission caveat (`Selection required` events are NOT sent to "listen to all events" endpoints)

<!-- 2. PER-EVENT ENTRY BLOCK (<li class="ApiReference-Element"> in /api/events/types HTML; flat list in .md) -->
[Event Identifier] Monospace `resource.event` name (`invoice.paid`, `customer.subscription.updated`) inside `<h4 data-testid="element-title"><button data-testid="element-link">` (v2 prefixes `v1.` / `v2.` and links `?query=<name>`)
[Payload Target Line] `data.object is one of: <linked object type(s)>` (links `#invoice_object` / `#subscription_object`; omitted on v2 flat list where `related_object` is on /api/v2/core/events/object)
[Opt-In Badge (conditional)] `Selection required` flag when excluded from wildcard subscriptions
[Trigger Summary] 1-2 sentences starting `Occurs whenever...` or `Occurs when...` + optional restriction ("Sent to the related application only")
  (Note: No inline JSON payload, no HTTP delivery/retry table, and no per-event action instructions appear on /api/events/types entries.)

<!-- 3. EVENT ENVELOPE SCHEMA (/api/events/object, /api/v2/core/events/object) -->
[Right Column] Full sample Event JSON payload (`id`, `object`, `api_version`, `created`, `data.object`, `livemode`, `pending_webhooks`, `request`, `type` for v1; `related_object`, `changes`, `context`, `reason`, `snapshot_event` for v2)
[Left Column] Attribute definitions

<!-- 4. DOMAIN ACTION & WORKFLOW INTEGRATION LAYER (/billing/subscriptions/webhooks, /invoicing/integration/workflow-transitions) -->
[Curated `Event | Description` Table] Filters to 10-20 domain-relevant events and adds concrete integration actions per event (e.g., "Inspect `last_finalization_error`...", "Respond by calling Finalize...")

<!-- 5. DELIVERY, DEBUGGING & SECURITY OPERATIONS (/webhooks, /event-destinations) -->
[Setup] Dashboard/API, 16-destination limit (max 3 uniquely versioned snapshot destinations), local CLI
[Handler] Raw body requirement + framework snippets
[Debugging] Workbench `Event deliveries` + 6-row `Fix HTTP status codes` table (`Unable to connect`, `3xx`, `4xx`, `5xx`, `TLS error`, `Timed out`)
[Delivery Guarantees] 3-day live exponential backoff / 3 sandbox retries; 15d Dashboard / 30d CLI manual resend; non-guaranteed ordering; API version pinning at event creation
[Security & Reliability Best Practices] Dedupe via `event.id`, subscribe only to needed events, async queue, CSRF exemption, TLS 1.2+, secret rolling with up to 7d overlap, IP allowlist + `Stripe-Signature` HMAC verification, replay protection, fast `2xx`
```

---

### 5.11 Changelog Entry
- **Real Stripe examples**: Index at `https://docs.stripe.com/changelog` and `https://docs.stripe.com/changelog/endive` (`shell_features.toc: False`); entries at `https://docs.stripe.com/changelog/endive/2026-10-28/customer-portal-subscription-pausing`, `https://docs.stripe.com/changelog/endive/2026-10-28/financial-addresses-v2-api-shape-updates` (Breaking), `https://docs.stripe.com/changelog/endive/2026-10-28/sequra-payment-method-support-invoices-subscriptions`, `https://docs.stripe.com/changelog/endive/2026-10-28/data-api` (`Public preview`, `shell_features.toc: True`).
- **Template**:

```markdown
<!-- 1. CHROME -->
[Breadcrumbs] Changelog > <Release Train> > <YYYY-MM-DD.train> > <Title>
[H1] Third-person singular present verb phrase ("Adds...", "Updates...", "Removes...") + [Optional status pill: `Public preview`]
[Top Upgrade Banner] "Planning an API version upgrade? Learn how to upgrade your integration."
[ActionBar] [Ask about this page] | [Copy for LLM] | [View as Markdown] | [Set up agent]
[Right-hand "On this page" TOC] (`shell_features.toc: True`)

<!-- 2. WHAT'S NEW -->
[H2] What's new
  - 1-2 short paragraphs (+ bullet list for multi-part API changes) summarizing the exact change with deep links to updated objects/parameters

<!-- 3. BREAKING EXPLANATION (breaking entries only) -->
[H2] Why is this a breaking change?
  - Concise statement of what breaks and what caller code must check before upgrading

<!-- 4. IMPACT -->
[H2] Impact
  - Who benefits or is affected, whether existing integrations are untouched, and whether adoption is optional or required

<!-- 5. CHANGES -->
[H2] Changes
  - 8-tab diff tables (`REST API`, `Ruby`, `Python`, `PHP`, `Java`, `Node.js`, `Go`, `.NET`)
  - Columns: `Parameter / Value / Fields / Methods | Change (Added / Removed / From → to) | Resources or endpoints / Enums`

<!-- 6. UPGRADE -->
[H2] Upgrade
  - 8-tab 6-step numbered upgrade checklist (Workbench version check -> SDK upgrade -> webhook API version -> test -> Connect test -> perform upgrade w/ 72h rollback)

<!-- 7. OPTIONAL RELATED CHANGES & FOOTER -->
[Optional `## Related changes`]
[CSAT Widget]
```

*(Index companion `https://docs.stripe.com/changelog`: H1 + subtitle -> upgrade link -> action bar -> toolbar filter chips [`Breaking changes`, `Product`] -> release-train H2 [`Endive`] -> reverse-chronological date/version H3s [`2026-10-28.endive` back to `2011-06-21`] -> product-area H4s [`Payments`, `Billing and invoicing`, `Connect`, `Financial accounts, payouts, and issuing`, `Additional updates`] -> 4-column tables [`Title | Affected Products | Breaking change? | Category`].)*

---
## 6. Guide Structure, Business Logic, Errors/Webhooks, API Reference & Writing Style Findings

### 6.1 Inspected Guide Skeletons & Component Mechanics
Verified across `5` guides + `1` development-environment guide (`#11`):
1. **Accept a payment** (`https://docs.stripe.com/payments/accept-a-payment`; variants `?payment-ui=checkout&ui=stripe-hosted`, `?payment-ui=checkout&ui=embedded-page`, `?payment-ui=elements&api-integration=checkout`):
   - Breadcrumb (`Accept a payment`) -> H1 + 1-line subtitle (`Securely accept payments online.`) -> top `Note` callout (`title="Not a developer?"`) -> `AdvancedPageSelector` (`Checkout` [sub-tabs: `Stripe-hosted page` | `Full embedded page`], `Elements`, `Mobile` [`iOS` | `Android` | `React Native`]) -> variant H1 (`Stripe-hosted page`) + 2-sentence lede -> `ComplexityCallout` (left preview image + `Try it out` link to `https://checkout.stripe.dev`; right `Integration effort` e.g. `Low code`, `Integration type`, `UI customization` bullets) -> Prerequisite install `CodeTabGroup` (`Ruby`, `Python`, `PHP`, `Java`, `Node.js`, `Go`, `.NET`) -> required collapsible numbered sections (`<div aria-expanded="true" class="Section Section--numbered">`: `1. Redirect your customer to Stripe Checkout` `[Client-side][Server-side]`, `2. Show a success page` `[Client-side][Server-side]`, `3. Handle post-payment events` `[Server-side]`, `4. Test your integration` with `TabGroup` `Cards | Wallets | Bank redirects | Bank debits | Vouchers`) -> collapsed optional sections (`aria-expanded="false"`: `Create products and prices` `[Server-side]` with `API | Dashboard` tabs, `Prefill customer data`, `Save payment method details`, `Separate authorization and capture`) -> `SeeAlso` (`5` links) -> CSAT footer (`Was this page helpful? Yes / No` + `Need help? Contact Support`).
   - **Callouts observed across variants**: `type="note"` (default `Note` or custom `title`), `type="caution"` (`Caution`), `type="mistake"` (`"Common mistake"`), `type="public-preview"`, `type="regional"` (`"Regional considerations"` + country pill e.g. `IN`).
2. **Send customer emails** (`https://docs.stripe.com/invoicing/send-email`):
   - Breadcrumbs (`Invoicing > Send customer emails`) -> H1 + subtitle (`Configure and send invoicing emails to your customers.`) -> 1-paragraph intro -> Caution callout (`title="Invoice compliance"`) -> H2 `Customer emails` (`10`-bullet overview + UI screenshot) -> H2 `Configure email reminders and notifications` (`4` numbered Dashboard steps + Caution callout `title="Regulatory compliance"`, H3 `Automatic email reminders for unpaid invoices` with `3` numbered steps, H3 `Email reminders` with `TabGroup` `Dashboard | API`, H3 `Email notifications` + Note callout) -> H2 `Additional email recipients` (Note callout + `6` numbered steps) -> H2 `Change the Stripe invoice template` -> H2 `Stop sending customer emails for successful payments` (`2` numbered steps) -> H2 `Disable Stripe invoice emails and send your own` -> H2 `Email PDF attachments` -> H2 `Email logs` -> `SeeAlso` (`4` links).
3. **Automatic collection** (`https://docs.stripe.com/invoicing/automatic-collection`):
   - Breadcrumbs (`Invoicing > Automated collections > Automatic collection`) -> H1 + subtitle (`Learn about Stripe's automatic recovery features for Invoicing.`) -> 1-paragraph summary -> H2 `Smart Retries` (conceptual explanation + `2`-bullet signal list + default policy rules `up to 8 retries within 2 weeks` + webhook behavior) -> H2 `Failed payment notifications` -> H2 `Manage invoices sent to customers` (`3` bold-lead bullet capabilities + H3 `Automatic reminders for one-off invoices`). No `See also` block.
4. **Automate customer emails** (`https://docs.stripe.com/billing/revenue-recovery/customer-emails`):
   - Breadcrumbs (`Revenue recovery > Automate customer emails`) -> H1 + subtitle -> 1-paragraph value summary -> H2 `Configure emails` (`4` numbered Dashboard steps) -> per-email-type H2s (`Failed payment notifications`, `Unpaid recurring invoice reminders`, `Trial ending reminders`, `Renewal reminders`, `Payment confirmation notifications`, `Expiring card notifications`) -> H2 `Link to a Stripe-hosted page` (includes `.mp4` video demo + `4` invalidation bullets) -> H2 `Test your configuration` -> H2 `Email logs`. No `See also` block.
5. **Receipts and paid invoices** (`https://docs.stripe.com/receipts`):
   - Breadcrumb (`Receipts`) -> H1 + subtitle -> 1-paragraph overview + **Use-case routing table** (`Use case | Guide`, `5` rows) -> H2 `Before you begin` (`3` prerequisite bullets) -> H2 `Automatically send receipts (Recommended)` (`2` numbered Dashboard steps + H3 `Specify a receipt email address` + `regional` callout `Mexico`) -> H2 `Manually send receipts` + H3 `Test receipts` -> H2 `Receipt URLs` + H3 `Expired receipt URLs` -> H2 `Paid invoice receipts` (Note callout + H3s `Create paid invoices with Payment Links`, `Automatically send paid invoices with Checkout`, `Invoice receipt timing`, `Custom invoice data`, `Invoice language` table) -> H2 `Customize receipts` -> H2 `Connect receipts` -> `SeeAlso` (`2` links).
6. **Development environment (`"What you learn"`)** (`https://docs.stripe.com/get-started/development-environment?lang=node`):
   - Opens each language variant with `## What you learn` (`In this quickstart, you'll learn:` + `4`-bullet list) before `## Set up the Stripe CLI` and ends with `See also`.

---

### 6.2 Business Logic, State Transitions & Numerical Rules

#### Per-Domain Structural Findings (`#9`)
1. **Subscription statuses & lifecycle** (`https://docs.stripe.com/billing/subscriptions/overview`, `https://docs.stripe.com/billing/collection-method`, `https://docs.stripe.com/billing/subscriptions/cancel`):
   - **Chronological prose first**: `Subscription lifecycle` walks through `Create the subscription` -> `Handle the invoice` -> `Confirm payment` -> `Provision access to your product` -> `Update the subscription` -> `Handle unpaid subscriptions` -> `Cancel the subscription`.
   - **Status catalog table**: `Subscription statuses` defines `8` statuses (`trialing`, `active`, `incomplete`, `incomplete_expired`, `past_due`, `canceled`, `unpaid`, `paused`) in a 2-column table (`Status | Description`), embedding operational guidance inside descriptions (when to provision vs. revoke access, how `Most recent invoice` vs. `All invoices` status resolution settles `past_due` / `unpaid`).
   - **Cross-object state matrix**: `Payment statuses` links `3` objects in a 4-column table (`Payment outcome | PaymentIntent status | Invoice status | Subscription status`) for `Success`, `Fails because of a card error`, and `Fails because of authentication`.
   - **Conditional / `"What happens when..."` subsections**: `Configure subscription status resolution` contrasts `Most recent invoice` vs. `All invoices` with transition rules (`active -> past_due`, `paused -> past_due`, settlement conditions); separate subsections cover `Payment methods with delayed payment confirmation` (bypasses `incomplete` straight to `active`; later failure voids invoice while subscription stays `active`), `Initial payment succeeded`, `Initial payment requires a payment method`, `Handle failed recurring payments`, and `Requires action` (3DS). `/billing/collection-method` separates `charge_automatically` vs. `send_invoice` and `allow_incomplete` vs. `default_incomplete`.
2. **Invoice lifecycle & statuses** (`https://docs.stripe.com/invoicing/overview`, `https://docs.stripe.com/invoicing/integration/workflow-transitions`, `https://docs.stripe.com/billing/invoices/subscription`):
   - **Overview** (`/invoicing/overview`): Numbered 5-step `Invoice lifecycle` narrative -> 3-column `Invoice statuses` table (`Status | Description | Possible actions`) covering `draft`, `open`, `paid`, `void`, `uncollectible` -> per-status `H3` sections (`Draft invoices`, `Open invoices`, `Paid invoices`, `Void invoices`, `Uncollectible invoices`), each splitting `#### Dashboard` steps vs. `#### API` curl/endpoint instructions (`ContentTabs` in HTML) + `Credit notes` (`Effects on the invoice lifecycle` for `open` vs. `paid`).
   - **Transitions** (`/invoicing/integration/workflow-transitions`): Embedded static CDN SVG state diagram (`https://b.stripecdn.com/docs-statics-srv/assets/invoice_states_diagram_simplified.6990197f2efb082ee5885ae3afb40fda.svg`, `787x372`, HTTP `200`) -> 10-row `Transitions and endpoints` matrix (`Status | API Endpoint | Emitted Webhook | End Status`) -> `Finalize draft invoices` -> `Post-finalization` (`Finalized invoice restrictions` listing `7` immutable `customer_*` fields + void/duplicate workaround; `Emails after finalization` negative exclusion list) -> `Asynchronous payments`.
   - **Subscription invoices** (`/billing/invoices/subscription`): Separates `New subscription invoices` vs. `Subscription renewal invoices` and documents a 4-tier `Collect payment` fallback order table (`Priority | Payment method | API attribute`).
3. **PaymentIntent & SetupIntent lifecycle** (`https://docs.stripe.com/payments/paymentintents/lifecycle`, `https://docs.stripe.com/payments/payment-intents/verifying-status`):
   - `/payments/paymentintents/lifecycle`: Side-by-side 3-column `Lifecycle` table (`State | Payment Intent | Setup Intent`) across `6` states (`Requires payment method`, `Requires confirmation`, `Requires action`, `Processing` [notes `requires_capture` for separate capture], `Succeeded`, `Canceled`), plus an inline `API changes` blockquote noting the `2019-02-11` rename from `requires_source`/`requires_source_action`.
   - `/payments/payment-intents/verifying-status`: 3-column UI-to-API mapping table (`PaymentIntent status | Payment status | Description`) translating `7` API `status` enums into Dashboard statuses (`Incomplete`, `Pending`, `Uncaptured` or `Partial capture`, `Succeeded`, `Canceled`), plus a `confirmPayment` outcome table (`Event | What Happened | Expected Integration`).
4. **Dunning, Smart Retries & revenue recovery** (`https://docs.stripe.com/billing/revenue-recovery`, `https://docs.stripe.com/billing/revenue-recovery/smart-retries`, `https://docs.stripe.com/billing/revenue-recovery/customer-emails`):
   - `/billing/revenue-recovery`: Hub with product feature links + local-storage interactive checklist (`- [ ] Set up failed payment retries`, etc.).
   - `/billing/revenue-recovery/smart-retries`: Opens with a **negative exclusion list** (`Stripe doesn’t retry payments when:` — no payment method, hard decline code, India-issued card, disconnected Connect account) -> `Configure retries` (Dashboard nav paths) -> `Payment method ordering` (`4`-priority table) -> `Smart Retries` (AI signals + defaults) -> `Webhook events` (`invoice.payment_failed`, `attempt_count`, `next_payment_attempt`, `invoice.updated` caveat for Automations) + explicit `9`-code `Hard decline codes` list -> `Custom retry schedule` + `4`-option post-exhaustion outcome table (`Cancel the subscription`, `Mark the subscription as unpaid`, `Leave the subscription past-due`, `Pause the subscription`) -> `Retry local payment methods` `6`-row capability matrix (`Local payment method | Retryable failures | Maximum retries | Maximum retry period | Mandate requirements | Release phase`).
5. **Proration rules & calculation examples** (`https://docs.stripe.com/billing/subscriptions/prorations`, `https://docs.stripe.com/billing/subscriptions/billing-mode/compare`):
   - Intuitive example (`$10 -> $20` halfway = `-5 USD` credit + `+10 USD` debit = `+5 USD` total) -> boolean classification table `Identify proration items` (`11` scenarios marked `✓ true` or `❌ false` with `Example`) -> `Proration time granularity` (second-level) -> `Prorations and discounts` (`discountable=false` rule + same-call modification examples) -> dual boundary tables (`What triggers prorations`, `6` rows vs. `What doesn’t trigger prorations`, `19` rows grouped into `Configuration and settings updates`, `Metadata and descriptive fields`, `Updates that act as settings for future non-proration billing changes`) -> edge cases (`When prorations are applied`, `Prorations and unpaid invoices`, `Taxes and prorations`) -> `Credit prorations` comparing `billing_mode=classic` vs. `flexible` side-by-side with multi-step curl/JSON scenarios -> `Preview a proration` (full `create_preview` JSON response + `proration_date` anti-drift pattern) -> `Control proration behavior` (`create_prorations`, `always_invoice`, `none`).

#### Cross-Cutting Lifecycle Pattern Audit & Concrete Numerical Windows
- **State diagrams**: Rare — **only 1** of `7` inspected lifecycle HTML pages (`/invoicing/integration/workflow-transitions`) has a state diagram (static CDN SVG; zero Mermaid or interactive JS graphs). `subscriptions/overview`, `invoicing/overview`, `paymentintents/lifecycle`, `smart-retries`, and `prorations` have **zero** diagrams in SSR HTML or `.md`.
- **Four transition/mapping table archetypes**:
  1. `Status | Description` or `Status | Description | Possible actions`
  2. `Status | Trigger/Endpoint | Emitted Webhook | End Status`
  3. Cross-object / UI mapping (`Payment outcome -> PI -> Invoice -> Subscription`, or `API status -> Dashboard badge`)
  4. Inclusion/exclusion matrices (`What triggers` vs. `What doesn't trigger`, `Scenario | ✓ true / ❌ false | Example`, `Local PM | Retries | Window`)
- **Concrete numerical & timeline examples verified across Stripe lifecycle pages**:
  - `23 hours`: initial `incomplete` subscription payment window before `incomplete_expired` + `void` invoice (`/billing/subscriptions/overview`, `/billing/collection-method`).
  - `37 months`: lookback window for `All invoices` subscription status resolution (`/billing/subscriptions/overview`).
  - `~1 hour` / `72 hours`: renewal `draft` window after `invoice.created` before auto-finalization, and `72`-hour max wait if webhook does not return `2xx` (`/billing/invoices/subscription`, `/invoicing/integration/workflow-transitions`).
  - `3 days` (live exponential backoff) vs. `3 times over a few hours` (sandbox) for webhook delivery (`/invoicing/integration/workflow-transitions`, `/webhooks`).
  - `up to 8 retries within 2 weeks`: default Smart Retries (configurable: `1 week`, `2 weeks`, `3 weeks`, `1 month`, `2 months`); custom schedule up to `3 retries`; local PM caps: ACH `2 / 40 days`, ACSS `1 / 30 days`, AU BECS `4 / 30 days`, Bacs `2 / 30 days`, NZ BECS `1 / 5 calendar days`, SEPA `2 / 30 days` (`/billing/revenue-recovery/smart-retries`).
  - `send_invoice`: up to `3` reminders from `10 days` before due date to `60 days` after; post-due subscription action at `30, 60, or 90 days` (`/billing/collection-method`).
  - Emails: `7 days` before trial ends (`3 days` for `customer.subscription.trial_will_end` webhook), `1 month` before card expiration, `30 days` hosted recovery link validity, `60 days` email log retention (`/billing/revenue-recovery/customer-emails`, `/billing/subscriptions/webhooks`).
  - Dollars & dates: `1,000 USD` bankruptcy write-off (`/invoicing/overview`); `$10 -> $20` halfway (`-5 USD` / `+10 USD` = `+5 USD`), `April 1 -> April 11 (none) -> April 21 (always_invoice)` (`classic` `-334` cents vs. `flexible` `0` cents), `Feb 1` `$10+$20` + `$5` coupon (`classic` `-250` cents vs. `flexible` `-417` cents), and `create_preview` JSON (`-166` + `541` + `3252` = `3627` cents) (`/billing/subscriptions/prorations`).

---

### 6.3 Errors, Declines & Webhooks Findings (`#12`)

- **Error codes catalog (`https://docs.stripe.com/error-codes`)**:
  - **185** error-code rows verified in both `.md` and SSR `<tbody>`.
  - Uses **hyphenated** `<td id="...">` anchors (`#account-closed`, `#incorrect-cvc`) even though code strings use underscores (`account_closed`, `incorrect_cvc`) — matching `error.doc_url` returned by the API.
  - `<thead>` embeds `<input placeholder="Filter..." type="text">`; live JS filter behavior `NOT VERIFIED`.
- **Decline codes catalog (`https://docs.stripe.com/declines/codes`)** & companions (`/declines`, `/declines/card`, `/error-handling`):
  - Two separate H2 tables (**79** total rows verified in `.md` and SSR `<tbody>`):
    1. `Card decline codes`: **50** rows, `3` columns (`Decline code | Description | Next steps`), **underscored** `<td id="...">` anchors (`#generic_decline`, `#insufficient_funds` — inconsistent with `/error-codes`), inline `(Deprecated)do_not_try_again` / `(Deprecated)try_again_later` strings (not badge components), and explicit customer-disclosure privacy rules on `fraudulent`, `lost_card`, `merchant_blacklist`, and `stolen_card` (*"Don't report more detailed information to your customer. Instead, present it in the same manner as `generic_decline`."*).
    2. `Local payment method decline codes`: **29** rows, `4` columns (`Decline code | Charge outcome reason | Seller message | API error message`), separating internal `Seller message` from external `API error message` and stating retryability (`"Retries won't succeed"` vs. `"Retry attempts might succeed after..."`).
  - `/declines` classifies failures into `3` causes (`Issuer declines`, `Blocked payments`, `Invalid API calls`) with `Charge.outcome` JSON (`blocked`, `issuer_declined`, `invalid`).
  - `/declines/card` documents `network_decline_code` / `network_advice_code` (MAC), `advice_code` action table, `8`-retry card-network ceiling, and Dashboard UI screenshot (`declined-payment-dashboard...png`).
  - `/error-handling` serves an `.md` variant index (`?lang=ruby|python|php|java|node|go|dotnet`); `?lang=node` contains a `4`-row `Situation | Next action` decision table, `Before you begin`, `Read error details`, `Handle API request errors` (`try/catch`), `Test API request errors`, `Monitor webhooks`, `Inspect stored errors` (`last_payment_error`), and `9` per-error-type runbooks.
- **Centralized API Error Contract vs. Per-Endpoint Error Reality**:
  - `https://docs.stripe.com/api/errors` holds the **10-row HTTP Status Code Summary** (`200`, `400`, `401`, `402`, `403`, `404`, `409`, `424`, `429`, `500, 502, 503, 504`), **4-row Error Types** table (`api_error`, `card_error`, `idempotency_error`, `invalid_request_error`), and **16 Attributes** (`6` primary expanded: `code`, `decline_code`, `message`, `param`, `payment_intent`, `type`; `10` collapsed under `More / Expand all`: `advice_code`, `charge`, `doc_url`, `network_advice_code`, `network_decline_code`, `payment_method`, `payment_method_type`, `request_log_url`, `setup_intent`, `source`).
  - Inspected `5` individual endpoints (`/api/charges/create`, `/api/payment_intents/confirm`, `/api/subscriptions/create`, `/api/invoices/pay`, `/api/invoices/finalize`): **Stripe does NOT document per-endpoint error-code tables or 4xx/5xx error JSON examples in the right column** on v1 endpoints (`<pre>` blocks show request + 200 success JSON only; `Handling errors` is centralized on `/api/errors` behind SDK selection).
  - Instead, per-endpoint errors appear only inline in `3` places:
    1. `## Returns` prose (on `/api/charges/create`, `<a href="#errors">` is a **verified broken/stale anchor** because `id="errors"` does not exist anywhere in `/api/charges/create` HTML!).
    2. Parameter option descriptions that alter failure semantics (`payment_behavior=error_if_incomplete` returning HTTP `402` on `/api/subscriptions/create`, `error_on_requires_action` on `/api/payment_intents/confirm`, `forgive=false` on `/api/invoices/pay`).
    3. Stored-error object attributes (`last_payment_error`, `last_finalization_error`, `failure_code` / `failure_message` / `outcome`).
  - **API v2 exception**: v2 mutating/list endpoints (e.g., `/api/v2/core/accounts/create`) add `<ErrorList title="Error Codes">` (`<ErrorCell httpStatusCode="400" code="...">`) directly inside `Returns`.
- **Webhook Events & Delivery**:
  - **v1 Snapshot catalog (`https://docs.stripe.com/api/events/types`)**: Flat alphabetical catalog of **246** `resource.event` entries inside `<article>` (`data-testid="reference-element"`), **0** `<pre>` payload snippets, **0** per-event subpages (`/api/events/types/invoice.paid.md` -> HTTP `404`), and **no static `id=` attributes** on `<li>`/`<h4>`. Includes `data.object is one of:` links and conditional `Selection required` badges.
  - **v2 Thin event catalog (`https://docs.stripe.com/api/v2/core/events/event-types`)**: `.md` lists **275** entries (**218** `v1.*` + **57** `v2.*`), whereas SSR `<article>` and `<main>` contain **0** `v2.core.` occurrences (`1,381` in hydration JSON) and `?query=` does not filter SSR HTML (`NOT VERIFIED` as static DOM). `/api/v2/core/events/types.md`, `/event-destinations/thin-events.md`, `/events/thin-events.md`, `/events/event-types.md` all return HTTP `404`.
  - **Envelope wrappers**: `/api/events/object` (`id`, `object="event"`, `api_version`, `created`, `data.object`, `livemode`, `pending_webhooks`, `request`, `type`) and `/api/v2/core/events/object` (`id`, `object="v2.core.event"`, `changes`, `context`, `created`, `data`, `livemode`, `reason`, `related_object`, `snapshot_event`, `type`).
  - **Delivery & domain guides**: `/event-destinations` contrasts Thin vs. Snapshot events (`16`-destination limit, max `3` uniquely versioned snapshot destinations); `/webhooks` covers setup, raw body handler, `stripe trigger`, Workbench `Event deliveries` + `6`-row `Fix HTTP status codes` table (`Unable to connect`, `3xx`, `4xx`, `5xx`, `TLS error`, `Timed out`), retry/ordering/versioning guarantees (`15d` Dashboard / `30d` CLI manual resend; `7d` secret overlap), and security (`event.id` dedupe, TLS `1.2+`, `Stripe-Signature` HMAC + IP allowlist); `/billing/subscriptions/webhooks` bridges the gap with a curated `15+`-row domain event table and integration actions.

---

### 6.4 API Reference Two-Column Layout & Parameter/Return Conventions (`#24`)

- **Engine**: `data-type="multi-page-reference"` with lazy chunking (`lazilyLoadedContent: {before, after}`). Each page embeds `1–3` `<ApiSection>` blocks (e.g., `/api/customers`, `/api/customers/object`, `/api/customers/create`, `/api/v2/core/accounts/create` = `3` `ApiSection`s; `/api/customers/search`, `/api/v2/core/accounts/event-types` = `1`).
- **Grid (`ApiSectionGrid algolia-is-current-method`)**:
  - **Left Column (`ApiSection-MainContent`)**: 1-sentence intro -> `<ElementList>` (`Attributes` or `Parameters`) with primary `lessCommon: false` fields visible alphabetically (`10` primary + `22` `lessCommon` on `The Customer object`; `9` + `13` on `Create a customer`; `15` + `21` on `Create a PaymentIntent`; v2 `The Account object` shows `16` + `0`) and secondary fields behind `More attributes`/`More parameters` + `Expand all`. Type strings include primitives, fixed literals (`string, value is "customer"`, `string, value is "v2.core.event"`, `array of string, value is "india"`), unions (`object | integer`, `boolean | enum`), nested `Show child parameters`/`attributes`, and `<EnumValuesList>` under `Possible enum values` with `(Default)` prefix.
  - **Right Column (`ApiSection-Aside -> AsideContentStack`)**:
    - `/api` Introduction (`https://docs.stripe.com/api`) stacks `4` utility cards (`Just getting started?`, `Not a developer? Use Stripe's no-code options...`, `Base URL -> https://api.stripe.com`, `Client Libraries` with `7` language buttons).
    - `About the API` pages hold `<Table>`, `<Callout>`, `<ApirefCodeTabs>`, or `<ApiCodeResponse>` (`/api/enums` omits `<Aside>`).
    - Resource Overview holds `<EndpointList>`; Object pages hold `<ApiCodeResponse>` (`THE CUSTOMER OBJECT`); Endpoint pages hold `<ApirefCodegenSnippet>` (`9` tabs: `curl`, `CLI`, `Ruby`, `Python`, `PHP`, `Java`, `Node.js`, `Go`, `.NET`, synced to `?lang=`) + `<ApiCodeResponse>` (`Response`).
    - v1 embeds both `__resources` (legacy) and `__services` (`StripeClient`) patterns in HTML; v2 (`/api/v2/core/accounts/create`) uses `__services` + JSON `--data` CLI payloads only.
- **Wording & Phrasing Patterns (verified verbatim from Markdoc AST)**:
  - Standard identity boilerplate: `id`: `"Unique identifier for the object."`; `object`: `"String representing the object’s type. Objects of the same type share the same value."`
  - Inline constraints & units: `"The customer’s business name. This may be up to 150 characters."`; `"Limit can range between 1 and 100, and the default is 10."`; `"An integer amount in [currency]..."` / `"in the smallest currency unit"`.
  - Enum default marker: `"(Default) Stripe asynchronously captures funds..."`
  - Dynamic language-aware return prose via `<CodingWord word="dictionary" />` and `<CodingWord word="raise" />`/`"raises"` (`dictionary` vs. `object`, `raise` vs. `throw`):
    - **Create** (`/api/customers/create`): `"Returns a customer object if the call succeeded. The returned object will have information about subscriptions, discount, and payment sources, if that information has been provided. If an invoice payment is due and a source is not provided, the call will {raise} an error..."` (Newer endpoints simplify to `"Returns a PaymentIntent object."`).
    - **Retrieve** (`/api/customers/retrieve`): `"Returns the Customer object for a valid identifier. If it’s for a deleted Customer, a subset of the customer’s information is returned, including a deleted property that’s set to true."`
    - **List** (`/api/customers/list`): `"A {dictionary} with a data property that contains an array of up to limit customers, starting after customer starting_after... Each entry in the array is a separate customer object. If no more customers are available, the resulting array will be empty."`
    - **Delete** (`/api/customers/delete`): `"Returns an object with a deleted parameter on success. If the customer ID does not exist, this call {raises} an error. Unlike other objects, deleted customers can still be retrieved through the API..."`

---

### 6.5 Writing Style Analysis & Measured Prose Statistics (`#14`, `#17`)

Sampled visible prose `Paragraph` nodes across `8` real Stripe pages (**183 paragraphs, 340 sentences**; excluding `PlaintextOnly`, `CodeBlock`, `List`, `Table`, `Callout`):

| Metric | Observed Measurement | Examples & Notes |
| :--- | :--- | :--- |
| **Sentence length** | Mean **`15.6` words**, Median **`15`**, p90 **`24`**, Range **`3–38`** | Per-page medians stay tight at `12–20` words: `changelog` (`12`), `receipts` & `subscriptions/overview` (`14`), `send-email` & `accept-a-payment` (`15`), `customer-emails` & `how-connect-works` (`17`), `automatic-collection` (`20`). |
| **Paragraph length** | Mean **`29.0` words** (Median **`26`**); Mean **`1.86` sentences/paragraph** | **`76.5%`** are `1–2` sentences; **`92.3%`** are `1–3` sentences (max observed: `5`). Multi-condition rules break into bullets, tables, or numbered steps. |
| **Voice** | Active voice **`~95%+`** | Passive heuristic (`be + past participle`) flagged only **`16/340` (`4.7%`)** sentences. Clear actors: **`"Stripe"`** performs platform behavior (*"Stripe creates receipts for all successful payments and refunds..."* — `https://docs.stripe.com/receipts`), **`"you"`** performs user configuration (*"You can configure Stripe to send email notifications or reminders to your customer"* — `https://docs.stripe.com/invoicing/send-email`). |
| **Person & Direct Address** | Explicit `"you"`/`"your"`: **`156/340` (`45.9%`)**; With imperatives: **`183/340` (`53.8%`)** | Imperative-start examples: *"Enable email notifications..."*, *"Redirect to a Stripe-hosted payment page..."*. First-person `"we"`/`"our"` is rare (**`8/340` = `2.4%`**, mostly *"We recommend..."*). |
| **Tense** | Present simple + imperative **`~99%`** | Future `"will"`/`"won't"` appeared in only **`2/340` (`0.6%`)** sentences. Even future runtime events use present simple: *"Stripe sends a `checkout.session.completed` event when a customer completes a Checkout Session payment."* (`https://docs.stripe.com/payments/accept-a-payment?payment-ui=checkout&ui=stripe-hosted`). |

- **3-Tier Jargon Introduction**:
  1. **`Glossary` component**: Dotted-underlined hover/click definition in HTML (`Glossary-term` span on `/receipts`); expands inline as `*term* (definition)` in `text/markdown` (e.g., `*subscription*` and `*delayed*` on `https://docs.stripe.com/receipts`, `*webhook*` on `https://docs.stripe.com/invoicing/automatic-collection`, `*sandbox*` on `https://docs.stripe.com/billing/revenue-recovery/customer-emails`).
  2. **Immediate plain-English appositive**: *"Add an endpoint on your server that creates a Checkout Session. A Checkout Session is the programmatic representation of what your customer sees when they’re redirected to the payment form."* (`https://docs.stripe.com/payments/accept-a-payment?payment-ui=checkout&ui=stripe-hosted`).
  3. **Concrete examples before/alongside abstract terms**: *"...with delayed payment confirmation timing, such as ACH Direct Debit..."* (`https://docs.stripe.com/billing/subscriptions/overview`), *"Customer emails help prevent involuntary churn by notifying customers and giving them a chance to intervene when churn is likely, like when a payment fails."* (`https://docs.stripe.com/billing/revenue-recovery/customer-emails`).
- **"What Something Does" Before "How to Build/Configure It"**:
  - `https://docs.stripe.com/billing/subscriptions/overview`: Opens with *"Subscriptions let customers make recurring payments to access a product or service. When you create a subscription, Stripe automatically generates invoices, attempts payment collection, and manages the subscription status throughout its lifecycle."* before linking to `Design` / `Build` / `Quickstart`.
  - `https://docs.stripe.com/invoicing/automatic-collection`: Explains *what* Smart Retries does (*"Using AI, Smart Retries chooses the best times to retry failed payment attempts..."* + signals + `8 retries within 2 weeks` default) before Dashboard override steps.
  - `https://docs.stripe.com/billing/revenue-recovery/customer-emails`: Explains *why* customer emails exist (*"prevent involuntary churn..."*) before the 4-step `Configure emails` setup, and explains what the hosted page does + video + `4` invalidation rules in `Link to a Stripe-hosted page`.
  - `https://docs.stripe.com/changelog/endive/2026-10-28/customer-portal-subscription-pausing`: Explains user-facing capability first (*"Customers can pause subscriptions in the redesigned customer portal."*) before naming `features.subscription_pause.enabled`.
- **8 Concrete Stripe Writing Style Rules (`#17`)**:
  1. Pair every H1 with a `6–12` word outcome subtitle (`https://docs.stripe.com/billing/subscriptions/overview`).
  2. Explain what the feature does and why it exists before UI clicks or configuration (`customer-emails`, `automatic-collection`, `subscriptions/overview`).
  3. Enforce micro-paragraphs (`1–3` sentences, `~29` words mean); split multi-condition rules into bullets or tables.
  4. Target `~15` words/sentence (`mean 15.6`, `median 15`, `p90 24`).
  5. Write in present simple (`~99%`) with active actors (`<System>` vs. `you`/imperative, passive `<5%`).
  6. Introduce jargon via hover/inline `Glossary` definitions, immediate appositives, or concrete examples.
  7. Reserve typed, domain-titled callouts (`Note`, `Caution` e.g. `Invoice compliance`, `Common mistake`, `Regional considerations`) for non-obvious risks and edge cases.
  8. Keep the mandatory path expanded and collapse/defer optional add-ons (`Section--numbered` vs. collapsed optionals on `accept-a-payment`; `## Congratulations!` toggles on `checkout/quickstart`).

---

## 7. What a Non-Coder Product Owner Docs System Should Copy vs. Not Copy

Synthesized and prioritized across all four research tracks (`#19`, `#17`, `#16`, `#27`) for an audience of **non-coder product owners** (while preserving clean exports for engineers and AI agents):

### 7.1 Navigation & Sidebars
- **COPY (High Priority)**:
  1. **Task-first imperative verbs for guides** (`"Create an invoice"`, `"Pause subscriptions"`) paired with **plain domain nouns for area headers** (`"Customer management"`, `"Payment operations"`).
  2. **Ultra-tight label budgets** (`~2` words for areas, `~2–3` for sections, `~3–5` for links / max `~36–40` chars), decoupling short sidebar labels from fuller page H1 titles.
  3. **4–5 item chunking via non-clickable sub-headings** (`"Invoice lifecycle"`, `"Invoice customers"`, `"Invoice payments"` at `~4.77` links/heading) instead of 25-link walls.
  4. **`"Overview"` at root + `"How <X> works"` directly underneath** to establish the business mental model before setup steps.
  5. **Visual `HeroSection` + `CardGroup` grids with `toc: false` on Product Overviews**, using 1-sentence card summaries as visual navigation.
  6. **Explicit no-code / Dashboard tracks & semantic badges (`No code`, `Quickstart`)** plus **dual-audience `Copy for LLM` / `View as Markdown` exports**.
- **DO NOT COPY**:
  1. **Massive, deep single-topic trees** (`Payments` `753` items, `Connect` `476` items / depth `d5`); cap non-coder owner trees at depth `d2–d3` and `<=15–25` visible items per area.
  2. **Internal protocol/API jargon in top-level navigation** (`"Elements with Payment Intents"`, `"Checkout Sessions API"`, `"Use the Accounts v2 API"`).
  3. **Cross-topic taxonomy drift** (e.g., splitting Billing/Invoicing under `Revenue` while putting `Recurring payments` and `Payment Links` under `Payments`, or putting `Atlas` under `Payments` in the sidebar vs. `Revenue` on `/`).
  4. **Overlapping entry paths to the same goal** and **inconsistent clickable vs. non-link parent folders** (`5` of `8` `href=""` under `Stripe Connect`).
  5. **Hiding critical menus (`APIs & SDKs`, `Help`, `More`) purely in client-JS popovers** or bloating sidebar JSON with `99` historical `YYYY-MM-DD` changelog links (use a filterable changelog index instead).

### 7.2 Guides, Quickstarts, Changelogs & Writing Style
- **COPY (High Priority)**:
  1. **Outcome-first leads & "What before How"** before UI clicks or technical parameters.
  2. **Upfront triage tables & capability lists** (`Use case | Guide` on `/receipts`; `10`-bullet matrix on `/invoicing/send-email`).
  3. **`How <X> works` concept anatomy** combining chronological phases with outcome/status mapping tables.
  4. **Explicit `Dashboard | API` tab isolation & top `"Not a developer?"` escape hatches** so operational truth stays separate from engineering implementation without duplicating business rules.
  5. **Typed, domain-titled business/compliance callouts** (`Invoice compliance`, `Regulatory compliance`, `Common mistake`, `Regional considerations`).
  6. **Impact-first Changelog entries (`What's new` -> `Impact` -> `Changes`)** + **tight prose budget** (`~15`-word sentences, `1–3` sentence paragraphs, active present tense, inline `Glossary` tooltips) + **explicit `Before you begin` & `See also` blocks**.
- **DO NOT COPY**:
  1. **7-language `CodeTabGroup` sprawl & `Client-side`/`Server-side` install walls in the main reading path** (move engineering code to a dedicated tab or collapsible appendix).
  2. **Developer starter-repo split-pane builders as the primary "Quickstart"** (a non-coder owner quickstart should verify/configure a live feature or user journey, not assemble server files).
  3. **8-tab SDK class/enum diff tables (`## Changes` / `## Upgrade`) in owner changelogs** (replace with `What's new` + `User/Business Impact` + `Action required: None / Settings change / Engineering work`).
  4. **Hidden `<PlaintextOnly>` coding-agent prompt preambles that diverge from visible HTML**, **6-way combinatorial variant URLs (`AdvancedPageSelector`)** when a product has one real implementation, and **client-JS-only TOC/body rendering** (`toc-skeleton`).

### 7.3 Business Logic, Errors & Webhooks
- **COPY (High Priority)**:
  1. **Plain-language `Status | Description | Possible actions` tables** (`/invoicing/overview`) showing exactly what an owner/user can and cannot do in every state.
  2. **Pairing a simplified state diagram with a `(Current Status, Trigger, Notification, End Status)` transition table** (`/invoicing/integration/workflow-transitions`).
  3. **Upfront negative exclusion lists** (*"Stripe doesn't retry payments when..."*, *"What doesn't trigger prorations"*) to stop assumptions about automation scope.
  4. **Concrete dollar, date, and timing rules** (`23 hours`, `~1 hour` grace, `8 retries in 2 weeks`, `$10 -> $20` = `+$5`) so owners can verify billing math and SLA policies in seconds.
  5. **Internal Owner Explanation vs. Customer-Safe Message separation** (`/declines/codes` LPM `Seller message` vs. `API error message`, plus generic customer messaging for `fraudulent`/`stolen_card`).
  6. **Live-filterable error tables with actionable `Next steps` and Dashboard UI paths** (`Workbench`, `Billing > Revenue recovery > Retries`).
  7. **Domain-curated event/notification tables (`~15` events with owner actions)** (`/billing/subscriptions/webhooks`) instead of alphabetical API dumps.
- **DO NOT COPY**:
  1. **Fragmenting one entity's business rules across 4+ scattered pages** (keep status diagram, lifecycle transitions, retry policies, and Dashboard status labels unified per entity).
  2. **Omitting state diagrams on core lifecycles** (6 of 7 inspected Stripe lifecycle pages had zero visual diagrams).
  3. **Embedding 250-line `curl`/JSON walls inside business-logic math explanations** (`/billing/subscriptions/prorations`).
  4. **Centralizing errors with zero per-action error mapping** (plus broken `#errors` anchors like `/api/charges/create`).
  5. **Flat 246-item (v1) / 275-item (v2) alphabetical webhook dumps with no per-event pages, no sample payloads, and a v1/v2 split**, **SDK-language-gated error-handling guides (`?lang=node`)**, and **inconsistent anchors / raw inline deprecation prefixes** (`#account-closed` vs. `#generic_decline`, missing `id=` on `/api/events/types` `<li>`s, `(Deprecated)do_not_try_again`).

### 7.4 API, SDK & CLI References
- **COPY (High Priority)**:
  1. **Clean separation of technical reference from product tabs (`hidden: true`) + prominent `"Not a developer?"` escape card** on the API intro.
  2. **Two-tier progressive field disclosure (`More attributes` / `More parameters` + `Show child ...`)** so owners inspecting a data model see everyday fields first.
  3. **Plain Verb-Noun operation naming & predictable resource order** (`"Create a customer"`, `"List all invoices"`, `"Pause a subscription"`).
  4. **One-click LLM/Markdown export actions (`Copy for LLM`, `View as Markdown`)** so a non-coder owner can hand exact specs to an AI coding agent cleanly.
  5. **v2's explicit `Response attributes`, `Error Codes` lists, and human-readable conditional badges** (`required if calculating taxes`).
  6. **Single cross-language conventions guide + `?lang=` switcher** instead of duplicating semantic docs per language.
- **DO NOT COPY**:
  1. **32-group / 196-resource / 935-endpoint monolithic trees (plus 5 ghost placeholder groups in JSON)**.
  2. **Splitting docs across 3 incompatible engines** (`multi-page-reference` SSR vs. client-JS legacy `/js` & `/cli` vs. external Jazzy/Dokka/TypeDoc `stripe.dev`).
  3. **Fragmenting one UI concept (`Elements`) across 3 layouts** (`/payments/elements`, `/js#the_element`, `/sdks/stripejs-react`).
  4. **Omitting `"Optional"` labels** (make `Required` vs. `Optional` explicit for non-coders) and **exposing `__resources` vs. `__services` toggles or raw CLI flags in primary views**.
  5. **Silent AST-to-DOM mismatches** (`/api/customers` `<EndpointList>` omitting `<Event>` items in SSR HTML) and **representation jargon without plain domain context** (`"integer in the smallest currency unit"`).

---
## 8. Sources & Unverified Ledger

### 8.1 Complete HTTP(S) Source URL Index

*(All `docs.stripe.com` URLs below were fetched and verified with `Accept-Language: en-US,en;q=0.9` in HTML and/or `.md`.)*

#### Docs Home, Navigation Roots, Bundles & Redirects
- `https://docs.stripe.com/` (Docs Home + `__INITIAL_STATE__` navigation JSON + `docs.7aaf1e9816fcd6d9b3ee.js`)
- `https://docs.stripe.com/products` (`<ProductGrid>` matching homepage `#products`)
- `https://docs.stripe.com/llms.txt` (footer LLM index link)
- `https://docs.stripe.com/get-started`
- `https://docs.stripe.com/payments`
- `https://docs.stripe.com/revenue`
- `https://docs.stripe.com/risk`
- `https://docs.stripe.com/data`
- `https://docs.stripe.com/money-management`
- `https://docs.stripe.com/stablecoins`
- `https://docs.stripe.com/connect`
- `https://docs.stripe.com/development`
- `https://docs.stripe.com/billing`
- `https://docs.stripe.com/invoicing`
- `https://docs.stripe.com/subscriptions`
- `https://docs.stripe.com/payment-links`
- `https://docs.stripe.com/payments/checkout`
- `https://docs.stripe.com/payments/elements` (`https://docs.stripe.com/elements` redirects here)
- `https://docs.stripe.com/payments/advanced`
- `https://docs.stripe.com/payments/online-payments`
- `https://docs.stripe.com/terminal`
- `https://docs.stripe.com/radar`
- `https://docs.stripe.com/tax`
- `https://docs.stripe.com/revenue-recognition`
- `https://docs.stripe.com/atlas`
- `https://docs.stripe.com/climate`
- `https://docs.stripe.com/financial-connections`
- `https://docs.stripe.com/identity`
- `https://docs.stripe.com/issuing`
- `https://docs.stripe.com/treasury`
- `https://docs.stripe.com/capital`
- `https://docs.stripe.com/stripe-reports`
- `https://docs.stripe.com/data/sigma`
- `https://docs.stripe.com/data/data-pipeline`
- `https://docs.stripe.com/glossary`
- `https://docs.stripe.com/no-code`
- `https://docs.stripe.com/no-code/customer-portal`
- `https://docs.stripe.com/agents`
- `https://docs.stripe.com/quickstarts`
- `https://docs.stripe.com/cli/install`
- `https://dashboard.stripe.com/register`, `https://dashboard.stripe.com/login`, `https://dashboard.stripe.com/workbench`
- `https://support.stripe.com/`, `https://stripe.com/contact/sales`, `https://stripe.com/go/developer-chat`, `https://stripe.com/tax/pricing`, `https://markdoc.dev`

#### Product Sidebar Cited Sub-Pages (Sampled & Rule-Referenced URLs)
- `https://docs.stripe.com/get-started/use-cases`, `/get-started/use-cases/startup`, `/get-started/use-cases/invoices`, `/get-started/use-cases/in-person-payments`, `/get-started/use-cases/saas-subscriptions`, `/get-started/development-environment`, `/get-started/development-environment?lang=node`
- `https://docs.stripe.com/payments/payment-intents`, `/payments/payment-intents/asynchronous-capture`, `/payments/checkout-sessions-and-payment-intents-comparison`, `/payments/payment-element`, `/payments/use-cases/get-started`, `/payments/migrations`, `/payments/older-apis`, `/payments/managed-payments`
- `https://docs.stripe.com/payments/checkout/customization`, `/checkout/fulfillment`, `/payments/checkout/how-checkout-works`
- `https://docs.stripe.com/invoicing/no-code-guide`, `/invoicing/scheduled-finalization`, `/invoicing/hosted-invoice-page`
- `https://docs.stripe.com/billing/subscriptions/change`, `/billing/subscriptions/coupons`, `/billing/subscriptions/usage-based` (`hiddenFromNav: true`), `/billing/how-metronome-works-with-stripe`
- `https://docs.stripe.com/connect/dashboard`, `/connect/dashboard/understand-your-connect-business`, `/connect/onboarding`, `/connect/charges`, `/connect/manage-connected-account-payouts`, `/connect/tax-reporting`
- `https://docs.stripe.com/testing/overview`, `/testing`, `/testing#cards`, `/testing#declined-payments`
- `https://docs.stripe.com/event-destinations/overview`, `/events/how-events-work`

#### Guides, Quickstarts, Concepts & Changelogs Inspected
- `https://docs.stripe.com/payments/accept-a-payment` (variants `?payment-ui=checkout&ui=stripe-hosted`, `?payment-ui=checkout&ui=embedded-page`, `?payment-ui=elements&api-integration=checkout`)
- `https://docs.stripe.com/invoicing/send-email`
- `https://docs.stripe.com/invoicing/automatic-collection`
- `https://docs.stripe.com/billing/revenue-recovery/customer-emails`
- `https://docs.stripe.com/receipts`
- `https://docs.stripe.com/checkout/quickstart`
- `https://docs.stripe.com/payments/quickstart`
- `https://docs.stripe.com/billing/quickstart`
- `https://docs.stripe.com/webhooks/quickstart`
- `https://docs.stripe.com/invoicing/integration/quickstart`
- `https://docs.stripe.com/billing/subscriptions/overview`
- `https://docs.stripe.com/connect/how-connect-works`
- `https://docs.stripe.com/changelog`
- `https://docs.stripe.com/changelog/endive`
- `https://docs.stripe.com/changelog/endive/2026-10-28/customer-portal-subscription-pausing`
- `https://docs.stripe.com/changelog/endive/2026-10-28/financial-addresses-v2-api-shape-updates`
- `https://docs.stripe.com/changelog/endive/2026-10-28/sequra-payment-method-support-invoices-subscriptions`
- `https://docs.stripe.com/changelog/endive/2026-10-28/data-api`
- `https://checkout.stripe.dev` (linked from `accept-a-payment` `ComplexityCallout`)

#### Business Logic, Lifecycles, Errors, Declines & Webhooks Inspected
- `https://docs.stripe.com/billing/collection-method`
- `https://docs.stripe.com/billing/subscriptions/cancel`
- `https://docs.stripe.com/billing/invoices/subscription`
- `https://docs.stripe.com/invoicing/overview`
- `https://docs.stripe.com/invoicing/integration/workflow-transitions`
- `https://b.stripecdn.com/docs-statics-srv/assets/invoice_states_diagram_simplified.6990197f2efb082ee5885ae3afb40fda.svg` (787x372 SVG, HTTP 200)
- `https://docs.stripe.com/payments/paymentintents/lifecycle`
- `https://docs.stripe.com/payments/payment-intents/verifying-status`
- `https://docs.stripe.com/billing/revenue-recovery`
- `https://docs.stripe.com/billing/revenue-recovery/smart-retries`
- `https://docs.stripe.com/billing/subscriptions/prorations`
- `https://docs.stripe.com/billing/subscriptions/billing-mode/compare`
- `https://docs.stripe.com/error-codes`
- `https://docs.stripe.com/declines/codes`
- `https://docs.stripe.com/declines`
- `https://docs.stripe.com/declines/card`
- `https://docs.stripe.com/error-handling` (inspected `?lang=node`)
- `https://docs.stripe.com/webhooks`
- `https://docs.stripe.com/event-destinations`
- `https://docs.stripe.com/billing/subscriptions/webhooks`

#### API Reference Inspected & Catalogued
- `https://docs.stripe.com/api` (plus `?lang=node`, `?lang=python`), `/api/authentication`, `/api/errors`, `/api/errors/handling`, `/api/expanding_objects`, `/api/idempotent_requests`, `/api/include_dependent_response_values`, `/api/metadata`, `/api/pagination`, `/api/pagination/search`, `/api/pagination/auto`, `/api/request_ids`, `/api/connected-accounts`, `/api/versioning`, `/api/enums`
- `https://docs.stripe.com/api/customers` (`/object`, `/create`, `/update`, `/retrieve`, `/list`, `/delete`, `/search`)
- `https://docs.stripe.com/api/payment_intents` (`/object`, `/line_item`, `/create`, `/confirm`)
- `https://docs.stripe.com/api/charges/create`
- `https://docs.stripe.com/api/subscriptions/create`
- `https://docs.stripe.com/api/invoices/pay`, `/api/invoices/finalize`
- `https://docs.stripe.com/api/balance`
- `https://docs.stripe.com/api/mandates`
- `https://docs.stripe.com/api/billing/alert/notifications/object`
- `https://docs.stripe.com/api/events/object`, `https://docs.stripe.com/api/events/types`
- `https://docs.stripe.com/api/v2/core/accounts` (`/object`, `/create`, `/list`, `/event-types`)
- `https://docs.stripe.com/api/v2/core/events/object`, `https://docs.stripe.com/api/v2/core/events/event-types`
- Plus all `196` L2 resources and `935` L3 operations across all `32` rendered groups extracted from `window.__INITIAL_STATE__.navigation.products` on `https://docs.stripe.com/api` (enumerated verbatim in Section 3.2).

#### SDK, CLI & Terminal References Inspected
- `https://docs.stripe.com/sdks` (`https://docs.stripe.com/libraries` redirects here)
- `https://docs.stripe.com/sdks/server-side`
- `https://docs.stripe.com/sdks/stripejs-esmodule`
- `https://docs.stripe.com/sdks/stripejs-react`
- `https://docs.stripe.com/js`, `https://docs.stripe.com/js/elements_object/create_payment_element`
- `https://docs.stripe.com/stripe-cli`, `https://docs.stripe.com/cli`
- `https://docs.stripe.com/terminal/references/api/js-sdk`, `https://docs.stripe.com/terminal/payments/setup-integration`
- `https://github.com/stripe/stripe-node`, `https://raw.githubusercontent.com/stripe/stripe-node/master/README.md`
- `https://github.com/stripe/stripe-python`, `https://raw.githubusercontent.com/stripe/stripe-python/master/README.md`
- `https://stripe.dev/stripe-ios/docs`, `https://stripe.dev/stripe-android`, `https://stripe.dev/stripe-react-native`
- `https://stripe.dev/stripe-terminal-ios/docs/index.html`, `https://stripe.dev/stripe-terminal-ios/docs/Classes/SCPTerminal.html`
- `https://stripe.dev/stripe-terminal-android/`, `https://stripe.dev/stripe-terminal-android/core/com.stripe.stripeterminal/-terminal/index.html`
- `https://stripe.dev/stripe-terminal-react-native/api-reference/index.html`, `https://stripe.dev/stripe-terminal-react-native/api-reference/functions/useStripeTerminal.html`
- `https://stripe.dev/stripe-terminal-java/`

---

### 8.2 Unverified / NOT VERIFIED Ledger

Every client-JS-only, unrendered, 404, broken-anchor, or unexpanded observation is recorded verbatim below:

1. **Top Navigation `Search` Dialog (`https://docs.stripe.com/`)**: Client-JS Algolia search modal (`role="button"`, shortcut `/`, `aria-haspopup="dialog"`) — search modal UI and live query results are **NOT VERIFIED** in headless HTTP fetch.
2. **Top Navigation `Ask AI` Assistant Drawer (`https://docs.stripe.com/`)**: `id="StripeAssistant--Header-AskAI"`, `aria-label="Stripe Assistant"` — assistant drawer UI and runtime responses are **NOT VERIFIED** (client-JS interactive).
3. **Top Navigation `More` Overflow Menu (`https://docs.stripe.com/`)**: `aria-label="More documentation topics"`, `aria-haspopup="true"` — exact responsive breakpoint overflow items are **NOT VERIFIED** in headless HTTP fetch (client-JS responsive menu).
4. **Top-Right `APIs & SDKs` & `Help` Popover Menus (`https://docs.stripe.com/`, `/sdks`, `/development`)**: Absent from SSR DOM. Static link definitions were verified inside `docs.7aaf1e9816fcd6d9b3ee.js`, while runtime popover DOM rendering and click interaction are **NOT VERIFIED**.
5. **Homepage `"Try it out"` CLI Playground Tabs (`https://docs.stripe.com/`)**: Only the default tab (`Start a payment`) renders statically; switching to the remaining 6 tabs is client-JS interactive and **NOT VERIFIED**.
6. **Global Footer Country & Language Selectors (`https://docs.stripe.com/`)**: Client-JS popovers — interactive menu contents **NOT VERIFIED**.
7. **Right-Hand `"On this page"` TOC Links (`toc-skeleton`)**: Single-variant guides and concepts (`shell_features.toc: true`) render the `"On this page"` heading + `<div data-testid="toc-skeleton">` in SSR HTML with `data-toc-text` attributes on headings, while the clickable link list itself is JS-populated (**NOT VERIFIED visually / client-JS-only**). On multi-variant `accept-a-payment` and interactive quickstarts, `"On this page"` is absent in SSR HTML (**NOT VERIFIED visually / client-JS-only**).
8. **Interactive Split-Pane Integration Builder Quickstarts (`checkout/quickstart`, `payments/quickstart`, `billing/quickstart`, `webhooks/quickstart`)**: SSR HTML omits `<h1>` and the split-pane editor; the interactive split-pane DOM is **NOT VERIFIED (client-JS-only)** (step prose and multi-file code trees were verified via `__INITIAL_STATE__.article.content` and `.md`).
9. **Live Table Filter Inputs on `/error-codes` & `/declines/codes`**: SSR HTML embeds `<input placeholder="Filter..." type="text">` in `<thead>` above all `185` error rows and `50 + 29 = 79` decline rows; live client-side JS filtering behavior is **NOT VERIFIED** (requires interactive browser JS execution).
10. **v2 Thin Event Catalog Static Rendering & `?query=` Filtering (`https://docs.stripe.com/api/v2/core/events/event-types`)**: **NOT VERIFIED as static DOM** — `.md` lists `275` entries (`218` `v1.*` + `57` `v2.*`), whereas SSR `<article>` and `<main>` render only initial `v1.*` entries (`0` `v2.core.` occurrences in `<article>`/`<main>`, `1,381` in Next.js hydration JSON), and `?query=v2.core.account.created` does not filter SSR `<article>`. Full v2 event rendering and query filtering are client-JS-only.
11. **`https://docs.stripe.com/js` (`298` sections) & `https://docs.stripe.com/cli` (`63` sections) Runtime DOM**: Both pages serve empty `<section class="method"></section>` SSR stubs hydrated client-side via `APIDocs.load(window.INITIAL_STATE)`. Full item schemas were verified in embedded `window.INITIAL_STATE`, while runtime client-JS DOM rendering is **NOT VERIFIED**.
12. **`/api/*` Dynamic Toggles & Chevron Handlers**: Sidebar group/resource expand-collapse chevrons and `More attributes` / `More parameters` / `Expand all` toggles operate via client-side React handlers; dynamic click interaction is **NOT VERIFIED** in SSR-only inspection (full item data verified in `window.__INITIAL_STATE__`).
13. **`/api` JSON Ghost Placeholder Groups (`5` groups)**: `Provisioning`, `Extend`, `Signals`, `Data`, and `Analytics` exist in `window.__INITIAL_STATE__.navigation.products` (each linking to `https://docs.stripe.com/api`) with **`0` occurrences in SSR body HTML** (suppressed/unrendered in the live `/api` sidebar).
14. **`/api/customers` AST-vs-SSR Event Omission**: Markdoc `<EndpointList>` AST contains `6` `<Endpoint>` items and `3` `<Event>` items (`customer.created`, `customer.deleted`, `customer.updated`), yet SSR HTML in the overview section omits the `customer.created` events (`False` in SSR section text).
15. **HTML-vs-`.md` `<PlaintextOnly>` Divergence**: `PlaintextOnly` coding-agent instruction preambles appear in `text/markdown` (`.md`) and hydration JSON on `accept-a-payment`, `payments/quickstart`, `payments/paymentintents/lifecycle`, and `product overview` pages, but do **not** render in visible SSR `<article>` HTML.
16. **Broken Anchor on `https://docs.stripe.com/api/charges/create`**: `## Returns` links to `<a href="#errors">`, which is a verified broken/stale anchor (`id="errors"` does not exist anywhere in `/api/charges/create` HTML). Similarly, `/api/events/types` `<li>`/`<h4>` entries lack static `id=` attributes in SSR HTML (using `data-testid` + React `<button>`).
17. **Verified HTTP 404 URLs**:
    - `https://docs.stripe.com/api/events/types/invoice.paid.md` -> HTTP `404` (no per-event pages exist).
    - `https://docs.stripe.com/api/v2/core/events/types.md` -> HTTP `404`.
    - `https://docs.stripe.com/event-destinations/thin-events.md` -> HTTP `404`.
    - `https://docs.stripe.com/events/thin-events.md` -> HTTP `404`.
    - `https://docs.stripe.com/events/event-types.md` -> HTTP `404`.
    - `https://docs.stripe.com/terminal/references/api/javascript-sdk` -> HTTP `404` (canonical URL is `https://docs.stripe.com/terminal/references/api/js-sdk`).
18. **Unexpanded Subtrees in `Developer resources` & `Changelog`**: Under `Developer resources -> Extend Stripe`, `Build Stripe apps` (`44` visible d1–d3 sub-items) and `Use apps from Stripe` (`22` visible d1–d3 sub-items) were counted in JSON and not listed item-by-item; under `Changelog -> Previous versions`, the `99` historical `YYYY-MM-DD` date links (`2024-06-20` down to `2011-06-21` at `/changelog/YYYY-MM-DD`) were summarized by range and count rather than listed individually.
