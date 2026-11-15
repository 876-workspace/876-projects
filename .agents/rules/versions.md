# Provisioning, Manifests & Seeded Defaults Have No Versions

**Read when:** changing provisioning manifests, seeds, or default catalogs.

**Skip when:** the task does not involve provisioning manifests, seeds, or default catalogs.

Read this before changing anything that provisions, seeds, or declares a
structured default set: workspace/tenant provisioning, provisioning profiles
and manifests, system roles, payment terms, document notes/terms, module and
permission catalogs, feature seeds, email templates, report registries, or any
other "what a new org starts with" list.

Decision recorded by the owner on 2026-09-24
(`plans/sep/24-finance-shared-settings/DIRECTIVE.md`).

## The rule

**The platform is in development. Every provisioning path, manifest format,
and seeded default set is version 1, has one shape, and is upgraded by filling
in what is missing, never by a version ladder.**

- There is **one** code path per provisioned thing. It is idempotent and made of
  `ensure*` helpers that **create missing rows only**. An existing row, above
  all one an organization has edited, is never overwritten.
- **Changing a default is not a new version.** Add the new term, the new
  template, the new role. The next provisioning call, or a one-off
  `INSERT … ON CONFLICT DO NOTHING` backfill, creates it where it is missing.
  That is the whole upgrade path.
- Variation is a **defaults selector over the same format**, never a version:
  `getProvisioningDefaults({ countryCode, entryApp })` returning `JM_DEFAULTS`,
  never `v5`/`v6`. Jamaica is the current default.

## Format version vs. content revision

Two different things get called "version". Only one is allowed.

| Concept              | Example                                                                                  | Allowed?                                  |
| -------------------- | ---------------------------------------------------------------------------------------- | ----------------------------------------- |
| **Format version**   | `WORKSPACE_PROVISIONING_VERSION = 5`, `if (version < 4)`, `GREATEST(version, N)`         | **No.** Pinned at 1 or absent.            |
| **Content revision** | a provisioning profile's publish counter, `lifecycleVersion` used to reject stale events | Yes: it is audit/concurrency, not a shape |

A content revision may increase freely because code never branches on its
value. It only compares "same or newer". The moment code selects behaviour by
a revision number, it has become a format version.

A persisted `manifestVersion`/`formatVersion` field may exist only as a
constant `1`. Changing the format means editing the one format and migrating
stored data to it in place, not writing `2` and a reader for both.

## Do not

- Do not add or bump a `*_VERSION` constant for provisioning, a manifest, or a
  default set.
- Do not add a `provisioning_version`-style column, or persist one on each row.
- Do not write `if (version < N)`, `=== N`, or a switch over versions.
- Do not write a `GREATEST(version, N)` or version-stamping migration.
- Do not build backward-compatibility shims, reverse/replay ladders, or
  per-version readers for a development-stage format.
- Do not assert a version number in a test (`toBe(5)`). Assert the rows that
  exist.
- Do not overwrite an organization's edited default while filling in a new one.

## When this changes

Versioned formats become legitimate only once an **external** consumer we do
not deploy (a published SDK, a third-party integration, or an importer of
exported manifests) depends on a shape. That needs an explicit owner decision,
recorded as a new architecture note. It does not happen through a drive-by
constant.
