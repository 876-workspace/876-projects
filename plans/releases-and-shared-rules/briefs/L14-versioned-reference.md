# L14: reference docs per released version

**Trigger:** first `0.2.0` of a published SDK. D19 (I35). Text: `guidance/later.md` § L14. One tool allowed:
`oasdiff` (Apache-2.0) run through `npx` or a downloaded binary in the CLI, never in the API.

## Do

1. Reference collections (`apps/api/src/modules/docs/docs.collectors*.ts`, MCP `docs_collect_reference`) accept
   `releaseId`; a collected reference attached to a released Release is immutable. Latest (`main`) stays as today.
2. `eight76 release publish --collect-docs` collects the unit's reference kinds at the tag and attaches them.
3. Docs reader: version selector (default: the version in production), and a "Changes since {version}" view; for OpenAPI
   the CLI computes the breaking-change list with `oasdiff` at publish and stores it on the release.

## Tests

Immutability, selector default, breaking list stored.
