# Versions: software versions move, formats stay at 0

**Read when:** adding or changing a version, a manifest, a provisioning format, a seeded default set, an API path
prefix, or anything named `*Version`, `V1`, `V2`.

**Skip when:** the task touches none of these.

Decision: `plans/releases-and-shared-rules/decisions/D01-everything-is-v0.md` (Community). The platform is pre-release.
Everything is version 0.

## Four things called "version"

| Thing                | Example                                                                | Rule                                                                                                                                                    |
| -------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Software version** | `@876/billing@0.3.1`, Invoice `0.4.0`                                  | SemVer `0.MINOR.PATCH`. Minor = breaking, patch = everything else. Changed only through a changeset and a release. No `1.0.0` without its own Decision. |
| **Format version**   | `manifest_version`, `schemaVersion`, the `/v0/` path prefix            | `0`, or absent. One shape.                                                                                                                              |
| **Content revision** | a profile's publish counter, a record's `revision`, `lifecycleVersion` | Allowed. It counts edits; code only compares "same or newer".                                                                                           |
| **History**          | Prisma migration names, existing tags                                  | Never rewritten.                                                                                                                                        |

The moment code selects behaviour by a number, that number is a format version and must be `0`.

## Provisioning, manifests and seeded defaults

Every provisioning path, manifest format and seeded default set has **one shape** and is upgraded by filling in what
is missing, never by a version ladder.

- There is **one** code path per provisioned thing. It is idempotent and made of `ensure*` helpers that **create
  missing rows only**. An existing row, above all one an organization has edited, is never overwritten.
- **Changing a default is not a new version.** Add the new term, template or role. The next provisioning call, or a
  one-off `INSERT … ON CONFLICT DO NOTHING` backfill, creates it where it is missing.
- Variation is a **defaults selector over the same format**, never a version:
  `getProvisioningDefaults({ countryCode, entryApp })` returning `JM_DEFAULTS`. Jamaica is the current default.
- A persisted `manifest_version` / `formatVersion` field may exist only as the constant `0`. Changing the format means
  editing the one format and migrating stored data to it in place.

## Do not

- Do not add or bump a `*_VERSION` constant for a format, a manifest or a default set.
- Do not add a `provisioning_version`-style column or persist one per row.
- Do not write `if (version < N)`, `=== N`, or a switch over versions.
- Do not write a `GREATEST(version, N)` or version-stamping migration.
- Do not build compatibility shims, aliases, redirects from an old path, reverse/replay ladders or per-version readers.
- Do not name anything `V1`, `V2`, `-v2`, `_v2` (types, tools, files, flags, docs). Name the thing.
- Do not assert a version number in a test (`toBe(5)`). Assert the rows or the shape.
- Do not edit a `package.json` `version` by hand. Add a changeset (see `releases.md`).
- Do not overwrite an organization's edited default while filling in a new one.

## When this changes

A unit leaves v0 only by a Decision that says its contract is stable, recorded per unit. It never happens through a
drive-by constant.
