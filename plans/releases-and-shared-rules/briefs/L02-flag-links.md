# L02: feature-flag links

**Trigger:** Core exposes read-only flag state to Projects. D19 (I6). Text: `guidance/later.md` § L02.

**Confirm first:** the Core endpoint and the Projects provider slot for flags (`FLAGS_PROVIDER`, `apps/api/src/providers`).

## Do

1. `ChangeEntry.featureFlags String[]` (flag keys). Changeset front matter may carry `flags: [key]` in a comment line
   `<!-- flags: key1, key2 -->`; the CLI reads it; `change_entry_create` accepts `featureFlags`.
2. Flag provider seam method `flagStates(keys)` → `{ key, state: on | off | partial, rolloutPercent? }`; Community's local
   provider returns `unknown`.
3. Release detail and notes context show "Behind flag {key} ({state})"; the notes validator warns when public text
   describes an entry whose flag is not `on` for everyone (`notes/behind-flag`).

## Tests

Parsing, provider seam with local and fake 876 providers, validator warning.
