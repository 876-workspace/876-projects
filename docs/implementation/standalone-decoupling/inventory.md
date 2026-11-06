# Standalone coupling inventory

Regenerate with node scripts/audit-876-coupling.mjs; verify with --check.
JSON records each path/symbol, line locations, source digest, classification, owner, action and target slice. Source lines and environment values are not retained.

| Class | Meaning | Records | Runtime records |
| --- | --- | ---: | ---: |
| A | Product domain | 1137 | 1079 |
| B | Hosted provider | 806 | 804 |
| C | Generic provider contract | 25 | 25 |
| D | Branding | 1392 | 1375 |
| E | Environment | 47 | 19 |
| F | Fixture | 1957 | 0 |
| G | Documentation/history | 663 | 0 |
| H | Wire/persisted identity | 81 | 81 |
| I | Extraction artifact | 328 | 316 |

## Scope and limits

Includes tracked and non-ignored new textual files. Excludes generated inventory, this script, lockfiles, binary/build output and real environment files. Classifications are transparent path/symbol rules in the script; they distinguish lexical product vocabulary from external requirements. They are a migration queue, not a secret/history audit or proof of production readiness.

## Reviewed boundary violations

No direct hosted implementation imports found in domain modules.

## Catalog reconciliation

See [catalog reconciliation](catalog-reconciliation.json) and the [product boundary](../../architecture/projects-product-boundary.md). Hosted milestones must be explicitly projected to product goals; existing commercial record IDs and plan grants remain intact. New Teams capability/permissions do not authorize an automatic plan grant.
