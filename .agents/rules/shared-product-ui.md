# Projects presentation ownership

**Read when:** changing a reused product screen or visual component.

**Skip when:** the change does not affect Projects presentation.

Projects presentation lives in `src/features/`, `src/components/`, and
`src/design-system/`. Reuse the existing owner; do not recreate internal
`@876/*-ui` packages or duplicate a surface for another adapter.

- Keep resource screens with their feature. Keep route composition beside the
  route. Follow [app structure](app-structure.md).
- UI renders typed product data; authorization and business rules belong in
  `src/server`. Browser visibility does not authorize an operation.
- Shared wire contracts belong in `sdk/`, not in a React module. Neither SDK,
  MCP, nor CLI may import web presentation.
- AI brand assets and React presentation live in `src/ai/branding/`; pure
  identity and manifest contracts shared with the API live in
  `sdk/src/shared/ai-branding/`.
- Use local Projects primitives and theme tokens. Tailwind scans `src/`;
  Next.js transpiles only the public SDK workspace.

See [SDK conventions](sdk-conventions.md) for transport and service boundaries.
