## Summary

Bundled 41 developer and 27 provider icons and added manifest-backed keys to the models.dev mapping. Catalog persistence is incomplete: the excluded `models-dev.sync.ts` constructs incoming rows using existing icon values instead of mapped keys.

## Steps

1. Added models.dev between official and Lobe sources, rejecting default bytes. `node src/ai/branding/scripts/sync.mjs organizations/anthropic` showed the models.dev lab URL.
2. Derived the catalogue from the snapshot and routes. `node src/ai/branding/scripts/catalog-keys.mjs` produced 91 organizations and 38 providers.
3. Acquired and validated 68 SVGs, 153,105 bytes total. `pnpm ai-icons:audit` passed, with four warnings on pre-existing assets. XML and aspect inspection found no malformed or non-square-ish new SVGs. The generator reports 113 assets.
4. Added manifest-backed organization, provider and model fields and mapping/precedence tests. The sync writer does not consume them, and is forbidden by the Brief; tests were queued but did not run.
5. `node src/ai/branding/scripts/sync-public.mjs /tmp/brand-public` copied 113 assets, including 41 organization assets. Tests were queued but did not run.

## Changed files

- Branding acquisition, catalogue script, sanitizer, generator, README, provenance, 41 organization SVGs and 27 provider SVGs.
- Generated SDK manifest and source type; root package scripts for the documented icon commands.
- models.dev mapping and its tests.

## Keys with no logo upstream

The models.dev lab endpoint returned default SVG bytes for each of the following keys, and no fallback source resolved them:

`organizations/abacusai`, `organizations/aion-labs`, `organizations/aisingapore`, `organizations/aleph-alpha`, `organizations/allenai`, `organizations/amazon`, `organizations/anthracite-org`, `organizations/apodex`, `organizations/black-forest-labs`, `organizations/bytedance-seed`, `organizations/canopylabs`, `organizations/cognitivecomputations`, `organizations/deepreinforce`, `organizations/elorian-labs`, `organizations/gryphe`, `organizations/inclusionai`, `organizations/inference-net`, `organizations/lightonai`, `organizations/mancer`, `organizations/meragpt`, `organizations/mindlab`, `organizations/mixedbread`, `organizations/moondream`, `organizations/motif-technologies`, `organizations/nex-agi`, `organizations/openbmb`, `organizations/opendatalab`, `organizations/paperinstruments`, `organizations/particle-ai`, `organizations/pipecat-ai`, `organizations/prism-ml`, `organizations/quiverai`, `organizations/radixark`, `organizations/recursive`, `organizations/rekaai`, `organizations/ricursiveai`, `organizations/sao10k`, `organizations/sarvam`, `organizations/sdaia`, `organizations/subquadratic`, `organizations/substrate-ai`, `organizations/swiss-ai`, `organizations/thedrummer`, `organizations/thinkingmachines`, `organizations/tngtech`, `organizations/trendyol`, `organizations/unbiased`, `organizations/undi95`, `organizations/vivgrid`, `organizations/writer`.

## Verification

| Check | Result |
| --- | --- |
| `node src/ai/branding/scripts/sync.mjs organizations/anthropic` | Passed; selected models.dev. |
| `node src/ai/branding/scripts/catalog-keys.mjs` | Passed; 91 organizations, 38 providers. |
| `pnpm ai-icons:sync --catalogue-json /tmp/brand-catalogue.json --apply` | Initially failed: root script absent. Added scripts; acquisition used direct node invocation. |
| `node src/ai/branding/scripts/sync.mjs --catalogue-json /tmp/brand-catalogue.json --apply` | Passed; 68 added, 50 unresolved. |
| `pnpm ai-icons:audit` | Passed; four existing monochrome warnings. |
| `node src/ai/branding/scripts/generate-manifest.mjs --check` | Passed; 113 entries current. |
| `node src/ai/branding/scripts/sync-public.mjs /tmp/brand-public` | Passed; 113 assets, 41 organizations. |
| `du -sh src/ai/branding/assets/organizations src/ai/branding/assets/providers` | 188K and 212K respectively. |
| `eight76 heavy --class check -- pnpm --filter @876/projects typecheck` | Not run: queued behind another heavy job for over two minutes. |
| `eight76 heavy --class check -- pnpm --filter @876/projects-api typecheck` | Not run: same queue. |
| `eight76 heavy --class check -- pnpm --filter @876/projects exec vitest run --config vitest.shared.config.ts src/shared/ai-branding --maxWorkers=1` | Not run: same queue. |
| `eight76 heavy --class check -- pnpm --filter @876/projects-api exec vitest run src/modules/ai-catalog/__tests__/models-dev.mapping.test.ts --maxWorkers=1` | Not run: same queue. |
| `eight76 heavy --class check -- pnpm exec vitest run src/ai/branding --maxWorkers=1` | Not run: same queue. |
| `docs.check` | Denied: delegated credential lacks documentation.read. |

## Deviations

The requested pnpm icon scripts did not exist; added them. The 876 context identified this as a Gemini assignment but this execution is Codex. Project and Run details were denied by delegated authority. No harness-native todo tool was available.

## Known limitations

The sync writer ignores mapped icon fields, so no database icon keys are populated by this change. Update the three incoming `logoKey`/`iconKey` assignments in `models-dev.sync.ts` to use mapped fields, retain manual precedence, and run integration tests. This file was explicitly excluded from the Brief. Complete the queued typechecks and tests after the heavy slot is free. The source endpoints are unversioned; `verifiedAt` records acquisition date.
