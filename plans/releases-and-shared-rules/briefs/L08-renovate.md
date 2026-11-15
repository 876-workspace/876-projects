# L08: Renovate config and adoption PRs

**Trigger:** split Stage 3 begins (a product consumes `@876/*` packages by version from another repository). D19 (I26).
Text: `guidance/later.md` § L08.

## Do

1. `eight76 release renovate-config [--repo <path>]` writes `renovate.json` for the current repository: one
   `packageRules` group per producer Project (`matchPackageNames` = its packages), `rangeStrategy: pin`, schedule from a
   flag (default "before 6am on monday"), labels `adopt`. Recommend Renovate; never run it from 876.
2. Development links: a PR whose branch starts with `renovate/` and bumps an `@876/*` package links to the open adoption
   Issue for that consumer and producer (external key `adopt:{consumer}:{producer}`, Phase 06d).

## Tests

Generated config for a fixture repository; PR-to-Issue matching.
