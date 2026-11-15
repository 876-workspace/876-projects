# L07: supported versions and end of life

**Trigger:** a unit leaves v0, or a package is published to npm with consumers outside 876. D19 (I24). Text:
`guidance/later.md` § L07.

## Do

1. Release fields: `supportStatus` (`active | maintenance | deprecated | eol`, default `active`), `deprecatedAt`, `eolAt`,
   `deprecationNotice`, `supersededByReleaseId`.
2. Setting `deprecated` or `eol` requires `releases.publish` and a notice; it appears on the release, the unit page,
   the docs reference for that unit, `release_status` of consumers whose production bill of materials pins it, and the
   adoption Issue description.
3. For npm units, `eight76 release deprecate <unit> <version>` runs `npm deprecate` with the notice (only with `--npm`).

## Tests

Transitions, consumer warnings, CLI with npm mocked.
