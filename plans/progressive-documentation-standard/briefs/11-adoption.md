# Phase 11: Adoption on 876's own Projects

Orchestrator brief. It is not launched as one worker: the orchestrator performs steps 1–3 and 6–8, and launches one documentation worker per Brief in step 5. No product code changes.

## Goal

876's organization documents its own software at depth `extensive`: each of its Projects has a first map, the areas the owner names are documented, and the owner says, after reading one Application end to end, whether it explains what he is building. Proven by the adoption report.

## Decisions that apply

- **D16**: "The last phase is adoption, not construction… It is how the plan is proven."
- **D10**: the first map is five steps: detect, map, generate, outline, report.
- **D11**: a documentation Run documents one entity subtree; one Brief per Product Area or Subsystem; it reads only bound paths.
- **D21**: `documentation` is entitled on every Cloud plan.
- **D24**: an SDK is a Package in the Project that owns its source.

## Preconditions

- Phases 1–10, 12 and 13 are merged, and Projects Cloud is pinned to a Community revision that contains them.
- The definitions plan's Phase 10 is merged in the monorepo: each product's module catalog is passed to `docs_init`, and the registry export exists.
- The monorepo plan `product-sdks-and-operator-scope` is complete.

## Steps

1. **Settings.** For 876's organization set `docs.depth` to `extensive` and `docs.gate` to `all`. Confirm in the monorepo that `documentation` is entitled on every Cloud plan; if it is not, write one brief for that change in `/root/projects/876` and have it done first.
2. **First map**, once per Project, in this order: `INV` (repository `/root/projects/876`, containers of Invoice), `CONS`, `CLOUD`, `PROJ` (repository `/root/projects/876-projects`). For each: `docs_init` with the product's module catalog; `docs_collect_reference` for every generator the repository can feed (`openapi` for each service contract, `schema` for each Prisma schema file, `typedoc` for each SDK package where TypeDoc output can be produced, `error-catalog`, `statistics`); then write the `overview` page of each application, service and package from its manifest, README, route list and navigation only. Record the `docs_gaps` totals of each Project in the report.
3. **Choose the areas.** Unless the owner names others: in `INV`, the Product Areas Invoices and Payments; in the Project that owns Billing, the Billing service with its invoices and payments resources. Add the Project the owner asks about most next.
4. **Write the documentation Briefs**, one per Product Area or Subsystem, kind `documentation`, from the template `brief-documentation`. Each Brief's "Pages to publish" is the `docs_gaps` list for its entity; its "Scope" is the paths bound to that entity and its children; its "What is already known" lists the Decisions that govern the entity. A Brief has at most twenty pages; split a larger area by feature group.
5. **Launch** one documentation worker per Brief (`gemini-3.8-flash-high`), at most two at a time, on different Projects. A documentation worker changes no code.
6. **Review every published page**, not the report. Send back, as one continuation of the same Brief, each page that: does not start in plain words; states something it could not confirm as a fact; puts a rule's formula or a mechanism's steps on a feature page; lacks a field `extensive` requires; or documents a file where it should document a capability.
7. **Decide what nobody decided.** Open the Undecided view of each documented Project. Give the owner the list. For each item the owner answers, propose and record the Decision; the rule page then names it.
8. **The owner reads.** Give the owner the System map and one Application to read end to end, starting at its overview and following the feature pages of one area. Record in the report, in the owner's words, what he now understands and what is still unclear. Each unclear point becomes either a page to fix (a continuation Brief) or a change to the standard (a new decision file in this plan).

## What the report records

`plans/progressive-documentation-standard/reports/11-adoption-report.md`:

- `docs_gaps` totals per Project after the first map and after the documentation Runs;
- pages published per Brief, and how many were sent back and why;
- the cost of each Brief (model, duration, usage where 876 recorded it), and the average per page;
- the Undecided items found and the Decisions made from them;
- the owner's verdict from step 8;
- changes to the standard that adoption showed are needed, each with its decision file.

## Done when

The owner has read one Application end to end and his verdict is recorded; every documented entity has the depth `documented`; the cost per page is known.
