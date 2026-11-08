# Standalone coupling inventory

Regenerate with node scripts/audit-876-coupling.mjs; verify with --check.
JSON records each path/symbol, line locations, source digest, classification, owner, action and target slice. Source lines and environment values are not retained.

| Class | Meaning | Records | Runtime records |
| --- | --- | ---: | ---: |
| A | Product domain | 1218 | 1160 |
| B | Hosted provider | 18 | 16 |
| C | Generic provider contract | 15 | 15 |
| D | Branding | 1485 | 1468 |
| E | Environment | 34 | 12 |
| F | Fixture | 1620 | 0 |
| G | Documentation/history | 725 | 0 |
| H | Wire/persisted identity | 65 | 65 |
| I | Extraction artifact | 329 | 317 |

## Scope and limits

Includes tracked and non-ignored new textual files. Excludes generated inventory, this script, lockfiles, binary/build output and real environment files. Classifications are transparent path/symbol rules in the script; they distinguish lexical product vocabulary from external requirements. They are a migration queue, not a secret/history audit or proof of production readiness.

## Reviewed boundary violations

No direct hosted implementation imports found in domain modules.

## Catalog reconciliation

See [catalog reconciliation](catalog-reconciliation.json) and the [product boundary](../../architecture/projects-product-boundary.md). Hosted milestones must be explicitly projected to product goals; existing commercial record IDs and plan grants remain intact. New Teams capability/permissions do not authorize an automatic plan grant.
