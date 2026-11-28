# Phase 6: Every module has a page the owner can read and correct

## Goal
The module book is a page in Projects, readable on a phone, that a product owner can learn from.

## Work
0. Catalog discovery: extend `software.seed.ts` and the existing collectors to read workspace packages, Express routes, Prisma models, jobs, Next.js routes, `modules.ts` files and import dependencies, run by the daemon after main moves. Results are `confirmed`, carry commit and path, and never overwrite a person's wording. A removed source marks the entity missing. Run the structural map in `software.system-map.ts` on the result. No model calls.
1. `Software` in a project lists applications, areas and modules as a tree with counts in words: "8 of 11 rules have a test", "3 differ", "5 questions".
2. Module page tabs: **Overview** (purpose, what it does, what it deliberately does not do, relations as sentences and a small diagram, reusing `docs.why` for decisions); **Rules** (each with Agreed, Code, Proof, Reviewed, its example and links); **Flows** (states and moves, what is not allowed); **Settings** (scope, default, effect on existing records, permission); **Technical** (services, packages, data ownership, code links, decisions); **History** (behaviour changes, issues, releases).
3. A rule that differs shows both texts side by side with its Issue. Status is never shown by colour alone.
4. Owner actions, for people with the permission: Agree, Change the wording, Reject, Mark reviewed, Answer, Add an example, Report a problem. Each is one tap from the rule.
5. Examples are written in plain fields: starting point, action, expected result.
6. Reuse Docs reader parts and the shared components; docs pages link to the module and back. No separate documentation copy.
7. Empty tabs do not render. Loading, error and no-permission states exist.

## Verification
Component and route tests for permission and second-organization isolation. Browser at 390 and 1440 px, light and dark, keyboard only, with a fixture module covering all four facts.

## Report
`reports/06-module-pages-report.md`
