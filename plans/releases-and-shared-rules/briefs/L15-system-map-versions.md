# L15: live versions on the System map

**Trigger:** Phase 08 shipped and the deployed page is in use. D19 (I36). Text: `guidance/later.md` § L15.

## Do

`software.system-map.ts` accepts `includeDeployments`; each entity with a release unit gets `{ production, staging,
behind }`; edges where the consumer runs a behind or breaking-behind version are flagged. The System map view
(`src/features/docs/system-map.ts` and its component) gets a "Show live versions" toggle (off by default).
`software_context` includes the same fields when asked.

## Tests

Enrichment with and without deployments; flagged edges.
