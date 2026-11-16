# Comparison of the five reviews

2026-11-16 · PROJ-238. This document compares the five reviews and records what each contributed to the plan.

| Code | Source | Where |
| ---- | ------ | ----- |
| A | agy swarm (account 1): Stripe's documentation anatomy | `/root/projects/876/stripe-docs-research/A-stripe-anatomy.md` |
| B | agy swarm (account 2): peers, integration docs, frontend docs, tooling | `/root/projects/876/stripe-docs-research/B-peers-and-tooling.md` |
| C | agy swarm (account 3): a standard any model can follow, gap analysis against 876 | `research/C-standard-for-any-model.md` |
| D | Orchestrator (Claude): Stripe verified from live HTML, PROJ review from the owner's screenshots | `research/D-orchestrator-findings.md` |
| X | ChatGPT Codex: assessment, readiness essay and a nine-phase implementation plan, pasted by the owner | Summarized in §2 (the full text was in the owner's message on 2026-11-16) |
| M | agy swarm (account 3): code map per phase | `research/code-map.md` |

## 1. Where all sources agree (taken as settled)

| Point | A | B | C | D | X |
| ----- | - | - | - | - | - |
| Keep Progressive Docs; fix presentation, naming, instructions and adoption | ✓ | ✓ | ✓ | ✓ | ✓ |
| Navigation by resource and task in human language; no routes or methods as labels | ✓ | ✓ | ✓ | ✓ | ✓ |
| Reader without the Project frame: one breadcrumb, no tabs, no project description | | | ✓ | ✓ | ✓ |
| Verification and approval out of the reading flow | | | ✓ | ✓ | ✓ (keeps a discreet indicator) |
| Implementation details (Zod, paths, permission keys) out of reader prose, kept elsewhere | | | ✓ | ✓ | ✓ |
| Generated reference first (OpenAPI, TypeDoc, MCP registry) | ✓ | ✓ | ✓ | ✓ | ✓ |
| No fabricated examples; real base URL; request and response | ✓ | ✓ | | ✓ | ✓ |
| No MDX migration; structured pages stay | | ✓ | ✓ | ✓ | ✓ (optional constrained MDX later) |
| Implementing agent writes; orchestrator reviews; no dedicated docs agent by default | | | ✓ | ✓ | ✓ |
| Failure and recovery documentation for integrations | | ✓ | | ✓ | ✓ |
| No rewrite of existing documentation now | | | | ✓ | ✓ |

## 2. Codex's plan (X), point by point, and what the plan did with it

| X proposal | Plan | Note |
| ---------- | ---- | ---- |
| Three experiences: product, developer/API, internal engineering | D07, D27 sets kept | Already PD-D27's doc sets; For maintainers is the internal set |
| Detection is path-based; first-match rule; extensive-only rules for permissions and UI | **D11** | Verified in code (`ruleFor`, `minDepth`) |
| Templates guarantee fields, not editorial quality | D09, D10, guidance §3–5 | Shapes, examples, checklist and checks |
| PR #94 reader never browser-checked | Phase 10 | Browser checks required for Phases 1–4 |
| Readable title independent of the entity's identifier | D06 (`sidebarLabel`, computed labels) | |
| MDX hybrid, constrained, optional later | **D13: no MDX** | B and C show MDX runs code; Stripe's Markdoc exists to avoid it. Validated blocks are a possible later plan |
| End-to-end flow docs (send invoice → Communications → provider → status) | D10 `workflow`, `message`, `integration`; D14 links across Projects | |
| Business rules: why, conditions, outcomes, examples, failure, enforcement and test evidence; intended vs verified | D10 `business-rule`; D05 tiers (evidence in detail and maintainer tiers) | Verified-versus-intended stays in PD-D15 data, shown to maintainers (D04) |
| Frontend: follow boundaries, not a fixed two-collection rule | D07 (two kinds of documentation; screens as `ui-surface`) | B gives the same evidence (Linear, Clerk, Supabase) |
| When to create a Project; email templates are not a Project | **D14** | The rule already existed (releases D10) |
| Progressive triggers: before, during, after, before completion | PD-D18 and PD-D20 already; D12 adds plan-time naming | |
| Spending and depth preferences | Unchanged (PD-D06); D11 exempts risk rules | |
| Docs versioning, provenance, cross-project, security, recovery, release sync, localization, editorial quality, drift | D15 (localization, sensitive data); D09 (quality); D04 (provenance stays for maintainers); versioning deferred (§11) | |
| Small universal standard plus specialized templates and examples, not a huge prompt | guidance §1–5, `compactDocsTemplate` | |
| Reader vs Maintain; "Not yet checked" should not dominate | **D04** | Owner went further: no trust text for readers. Codex's discreet indicator kept for maintainers only |
| Progressive code-quality review; proving run on one Invoice workflow | Deferred (plan §11) | Out of scope for a docs plan; recommended next |
| Phase 0 audit · 1 shell · 2 navigation · 3 article · 4 code panel · 5 verification presentation · 6 authoring standard · 7 QA · 8 handoff | Phases 0, 1, 3, 4, 2, 5, 6, 8, 10, 11 | Plan adds Phase 7 (requirement rules), Phase 9 (PROJ adoption = PD Phase 17) and splits Codex's Phase 6 into templates, checks and guidance |
| Legacy multi-operation pages: virtual anchors; "Other operations" fallback | D06, D07, Phase 3 | Adopted as proposed |
| Mark internal routes "Internal" in the API reference | **D07: moved to For maintainers** | The owner's "just no" on MCP in the API reference; Stripe shows only callable APIs |
| Keep method as low-emphasis metadata in the menu | **D06: no method in the menu** | Stripe does not show it in the menu (verified) |
| No database migrations if avoidable | D01 | One optional migration for `sidebarLabel`, `regions` and `audience` |
| Zero edits to stored docs | **D02** | Phase 9 moves and archives only after owner approval (D16) |

What Codex missed that the plan adds:

1. **PD Phase 17 never ran.** This is why PROJ has one product and no generated API reference (D16, Phase 9).
2. **Server-side stripping** of maintainer fields. Hiding them in React would still send them to readers.
3. **Deterministic checks** with fix hints, as a rule catalogue (C), not only guidance.
4. **The `message` kind** for emails and SMS, which is Invoice's next work.

## 3. What each agy report added

**A (Stripe anatomy).**

- Verbatim sidebars across Stripe's products, the global header and the homepage layout.
- Page skeletons for each kind.
- Confirms D06's label rules and D10's shapes.
- Specifics are folded in as the brief writers need them: brief 03 for labels, brief 05 for shapes.

**B (peers and tooling).**

- **Integration failure patterns:**
  - a failure table with "is the outcome certain";
  - limits stated first;
  - OAuth invalidation causes, including that a Google password change revokes Gmail tokens;
  - delivery statuses and bounce types;
  - idempotency for sends;
  - webhook raw-body and retry traps;
  - WorkOS Vault key-context limits.
- **Permission and lifecycle formats:** the Action × role grid (GitHub); blocked transitions and computed badges versus stored statuses (Shopify, Stripe).
- **Tooling:** no MDX (MDX's own docs warn it is unsafe for untrusted authors); keep structured pages; validated blocks in about 1–2 weeks if wanted later.
- **Agent-ready docs:** a slim `llms.txt`, `.md` pages and `search.md`.
- Folded into D10, guidance §3.2, §3.4, §3.5 and §3.8, and plan §11.
- B's Invoice and Console checklist (§3.9: Google connect, email and PDF dispatch, bounces, SMS, webhooks, Vault, sessions) is the starting list for Invoice's first documentation pages when that work begins.

**C (standard for any model).**

- The reader leak inventory with line numbers.
- The three-tier split.
- The DW-01..DW-14 check catalogue with regexes and fix hints.
- Title and sidebar rules by kind, with twelve PROJ rewrites.
- The model-proof `business-rule` skeleton with a worked Invoice reminder example.
- The cost model and escalation rules.
- Folded into D05, D06, D09, D10, D12 and guidance §3–5, §8.
- Where C and D differed, the plan chose as follows:
  - **Status chips:** C removes all for everyone; the plan keeps a maintainer dot (D04).
  - **Sidebar label limit:** C allows 35 characters; the plan keeps 35 plus a 65-character title.
  - **Model names:** C suggests a cheap fast model for workers. For this plan the owner requires Claude Opus for every phase (2026-11-16; runbook §4). C's cost model still applies to future documentation work under D12.

**M (code map).** Per-phase files, functions, tests and commands. Phase 0 uses it to correct briefs and plan §7.

## 4. Open differences the owner may want to settle

1. **The maintainer status dot (D04).** The owner said no trust text in the page. The dot is shown only to maintainers. Remove it too if he prefers. Maintain still has everything.
2. **Phase 9 page moves.** Moving internal route pages to For maintainers changes placement, not prose. The owner approves the manifest first.
3. **"Knowledge base" as a name.** Stripe has no such tab; it puts concept pages inside each product's sidebar. The owner chose the name on 2026-11-14, so it stays.
