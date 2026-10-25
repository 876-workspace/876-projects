# Projects theming and organization branding

**Read when:** changing organization branding, accent colors, or app themes.

**Skip when:** the task does not involve themes or branding.

Use the existing Projects theme provider and shared `packages/ui` tokens.
Inspect the shell in `apps/projects` before changing theme ownership.
Shared branding contracts in `@876/core/branding` do not imply that Projects
owns Billing's branding preferences or has a branding editor.

- Components consume semantic CSS tokens, not stored hex values, arbitrary
  CSS strings, or organization-supplied HTML.
- Resolve organization branding server-side and pass plain serializable data
  through RSC boundaries. Do not refetch it from each client component.
- Reuse `--brand-accent`, its foreground/subtle tokens, and the existing
  resolver when adopting organization accents. Do not introduce a second palette.
- Compute readable contrast. Green remains a status color; a green accent
  must not make primary actions look like success states.
- Apply brand scope once at the owning shell and account for portalled menus/dialogs.
- Organization default appearance applies only until a member chooses a theme;
  never overwrite a personal preference with an organization default.
- Parse older stored preferences through the compatible resolver, not a strict
  new-write schema that makes old records unreadable.
- Keep branding storage at its canonical owner. If a cross-product requirement
  needs Core support, coordinate that contract rather than copying Billing tables.
- Organization logos use the Storage-backed upload/replacement lifecycle.

Read [module-settings.md](module-settings.md) for preferences,
[ui-design.md](ui-design.md) for semantic styling, and
[storage-architecture.md](storage-architecture.md) for image ownership.
