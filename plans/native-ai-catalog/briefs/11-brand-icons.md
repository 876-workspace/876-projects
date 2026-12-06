# Bundle developer and provider brand icons from models.dev

Issue: PROJ-364 · Plan: Native AI catalog, Phase 11 · Worker: Gemini `gemini-4-neon` high on agy3

## Objective

Developers and providers in the catalog show their logos instead of initials. models.dev publishes a logo for every provider and lab in its MIT-licensed repository. This phase:

- adds models.dev as an icon source in the existing branding pipeline;
- bundles logos for every developer (lab) and for the providers that matter, with provenance;
- makes the sync set the icon keys on catalog rows, so the web app resolves them through the existing manifest.

Logos stay bundled in the repository. Nothing is fetched at runtime.

**Why bundle (open question 2 in `research/ai-catalog-data-sources.md`):** the branding README already requires bundled assets with provenance, so the app works offline and never depends on a third party at runtime. Logos are shown only next to the name they identify, the same nominative use models.dev and OpenRouter make. Each file's source and licence are recorded in `sources.json`.

## Where you work

Only in `/root/wt/native-ai-catalog` (branch `feat/native-ai-catalog`, Phase 2 committed). Work in the step order below. After each step, run that step's check and add a line to your report, so a partial report is useful if your quota runs out.

## Facts you need (verified 2026-12-06)

**models.dev logos**

- URLs: `https://models.dev/logos/{provider}.svg` and `https://models.dev/logos/labs/{lab}.svg`. A missing logo redirects or falls back to `https://models.dev/logos/default.svg`; treat the default as "no logo".
- Source files: `providers/*/logo.svg` and `labs/*/logo.svg` in `github.com/anomalyco/models.dev` (MIT). `labs/` has 86 directories.
- No separate trademark notice was found (`research/ai-catalog-data-sources.md`, models.dev section, point 6).

**The branding pipeline: `src/ai/branding/` (read `README.md` first)**

- Files:
  - `assets/<category>/*.svg`: harnesses 29, models 1, providers 15;
  - `assets/sources.json`: provenance per asset (`source`, `sourceUrl`, `license`, `monochrome`, `verifiedAt`);
  - `scripts/sync.mjs`: probes pinned upstreams (official, Lobe Icons 1.95.1, Simple Icons 16.35.0) per `scripts/slug-overrides.json`, then sanitizes and writes;
  - `scripts/sanitize.mjs`, `scripts/generate-manifest.mjs`, `scripts/sync-public.mjs` and `scripts/audit.mjs`.
- The manifest is generated into the SDK. `sdk/src/shared/ai-branding/manifest.ts` is generated; never edit it by hand.
- `AI_BRAND_CATEGORIES` are `providers`, `models`, `harnesses` and `organizations` (`sdk/src/shared/ai-branding/types.ts`). There are no organization assets yet.
- `resolveOrganizationBrand` looks up `organizations/<key>`, and `resolveProviderBrand` looks up `providers/<key>` (`sdk/src/shared/ai-branding/resolver.ts`).
- The README's precedence is: verified manual override, official vendor asset, Lobe Icons, Simple Icons, trusted ecosystem source, then initials.
- Commands: `pnpm ai-icons:audit` and `pnpm ai-icons:sync` (find them in the root `package.json`).

**Catalog rows**

- `AiOrganization.logoKey` and `AiProvider.iconKey` exist. `AiModel.iconKey` exists; models use their developer's icon.
- After Phase 2, the labs are `AiOrganization` rows with `sourceKey: 'models-dev'`, and the providers are `AiProvider` rows.

## Steps

### Step 1. models.dev as a source

- In `scripts/sync.mjs`, add a `models-dev` source between official and Lobe Icons. It fetches `https://models.dev/logos/labs/<slug>.svg` for `organizations/*` keys and `https://models.dev/logos/<slug>.svg` for `providers/*` keys.
- Treat the `default.svg` bytes as not found: compare against a fetched copy of the default.
- Licence `MIT`. `sourceUrl` = the URL fetched.
- Add the source to `AiBrandAssetSource` in `sdk/src/shared/ai-branding/types.ts`, and to `slug-overrides.json` if per-key slugs are needed.
- Pin nothing: models.dev logos aren't versioned. Record `verifiedAt` as today.
- Check: `node src/ai/branding/scripts/sync.mjs organizations/anthropic` (dry run) shows the models.dev URL.

### Step 2. Which keys to bundle

Build the list from the committed snapshot `apps/api/src/modules/ai-catalog/sources/models-dev.snapshot.json.gz`:

- every lab, as `organizations/<lab>`;
- these providers, as `providers/<provider>`:
  - every provider whose ID is also a lab;
  - every provider an `AiRoute.gatewayProviderKey` names in `sdk/src/ai-catalog/seed/routes.ts`;
  - `openrouter`, `vercel`, `amazon-bedrock`, `azure`, `google-vertex`, `groq`, `together`, `fireworks-ai`, `deepinfra` and `cerebras`, where those IDs exist in the snapshot.

Write `scripts/catalog-keys.mjs`, which prints this list as JSON so it can be fed to `pnpm ai-icons:sync --catalogue-json`. Check what the audit's `--catalogue-json` expects in the README, and match it.

Check: the script prints the expected counts (about 91 organizations and 40–60 providers).

### Step 3. Fetch, sanitize and write

- Run `pnpm ai-icons:sync --catalogue-json <file> --apply`. Existing assets keep their source; don't replace an existing provider icon.
- Look at every new SVG: sanitize passes, it's square-ish, and it isn't the default logo.
- Set `monochrome: true` for single-colour black logos (they get dark-mode inversion in `AiBrandIcon`). Decide it from the SVG fills, not by guessing.
- Report the total bytes added. If more than 1.5 MB is added, stop and list the largest 20 in the report instead of continuing.
- Check: `pnpm ai-icons:audit` passes. `generate-manifest.mjs` has regenerated `sdk/src/shared/ai-branding/manifest.ts`.

### Step 4. The sync sets icon keys

- In the models.dev mapping (`apps/api/src/modules/ai-catalog/sources/models-dev.mapping.ts`):
  - set `AiOrganization.logoKey` = `organizations/<lab>` when that key exists in `AI_BRAND_MANIFEST` (import it from `@876/projects/shared/ai-branding`);
  - set `AiProvider.iconKey` = `providers/<id>` the same way;
  - set `AiModel.iconKey` to the developer's `logoKey`.
- A manual row's icon key is never overwritten. That's already guaranteed by merge precedence; add a test.
- Check: mapping tests for an icon present, an icon absent (null), and manual precedence.

### Step 5. Public sync and the web

- Make sure `scripts/sync-public.mjs` copies the new category (`organizations`) into `public/`. Run it into a temp directory and list the result.
- `AiBrandIcon` and the `resolve*Brand` functions need no change if the manifest is right. Run their tests.
- Check: `npx vitest run sdk/src/shared/ai-branding src/ai/branding --maxWorkers=1`.

## Constraints

- Before any command, set `PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL` to `postgresql://invalid:invalid@127.0.0.1:9/none`.
- Network access only to `models.dev` (plus the existing pinned upstreams the sync script already uses).
- Never bundle an SVG that fails sanitizing. Never hand-edit `manifest.ts`.
- Don't edit `apps/api/src/modules/ai-catalog/sources/models-dev.sync.ts`, other ai-catalog files except `models-dev.mapping.ts` and its tests, `cli/**`, `mcp/**`, or pages under `src/app/**`.
- Pre-launch: no compatibility aliases or re-exports.
- Heavy commands only through `eight76 heavy --class check -- <command>`; vitest by path with `--maxWorkers=1`.
- Don't commit, push, switch branches, stash or reset.

## Out of scope

Model-specific icons (models use the developer's icon), custom organization branding in Storage, and runtime fetching.

## Verification

Run and report each with its real output:

- `pnpm ai-icons:audit`
- `pnpm --filter @876/projects typecheck`, `pnpm --filter @876/projects-api typecheck`
- `npx vitest run sdk/src/shared/ai-branding src/ai/branding apps/api/src/modules/ai-catalog/sources --maxWorkers=1` (by package)
- `du -sh src/ai/branding/assets/organizations src/ai/branding/assets/providers`

## Deliverables

Write `plans/native-ai-catalog/reports/11-brand-icons.md`: Summary, one line per step with its check result, Changed files (summarise the SVG count per category rather than listing each), the keys with no logo upstream, the bytes added, Verification table, Deviations, Known limitations.
