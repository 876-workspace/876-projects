# Where the Console colour look lives in Projects

## Context

Console renders its look from `theme/looks.css`: 1,073 lines of `data-console-*` rules covering seven colour looks and about 25 options, plus a development panel. That file says it is temporary, and that the chosen values move into the tokens once a look is settled. The starting look (`look-settings.ts`, `DEFAULT_LOOK`) is Mist, tinted cards, a floating glass sidebar with coloured icons, small-capital table headers, striped rows with a tinted hover, and 12.5px body text.

## Decision

Projects takes only those chosen values, written straight into `tokens.css`, `tokens.json`, `components.css` and `sidebar.css`. It does not copy `looks.css`, the `data-console-*` attributes, the panel or its script. Dark mode keeps its present colours, as in Console.

A person's own theme and text size still win: `personalThemeColors` sets inline properties on `<html>`, and every text token keeps its `calc(… * var(--projects-font-scale, 1))`.

## Rationale

The same result with one source for each value. Copying the switches would bring in about 900 lines that never apply.

## Alternatives considered

- Copy `looks.css` whole: a simpler sync, but dead rules and a second place that sets colours.
- Offer the looks as a user setting: Projects already has personal themes.

## Consequences

If the owner picks another look in Console, the token values are edited here once.
