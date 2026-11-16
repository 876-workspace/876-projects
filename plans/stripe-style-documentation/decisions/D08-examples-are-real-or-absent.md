---
id: D08
status: proposed
date: 2026-11-16
amends: PD-D25
---

# D08: Code examples are real or absent

## Context

The fleet page's code panel shows `curl -i 'http://localhost:3000/api/delivery/fleet'`, clipped, with no response and a horizontal scrollbar. Stripe's right column shows the request in the chosen language, then the response, from the real base URL.

## Decision

- The right column shows, in order:
  1. the method and path (or SDK signature, or CLI usage);
  2. the request example, with language tabs only for languages that have a real example (curl generated from the contract; the TypeScript SDK when an `sdk-method` page or TypeDoc entry exists);
  3. the response example.
- **Base URL:** the documented server URL from the OpenAPI document, or the Project's configured public API origin. `localhost` appears only in an example explicitly labelled **Local development**.
- **No fabricated responses.** When no documented response exists, the panel shows the response's status codes and schema link and says "No example response yet". The generated OpenAPI response example is used when present.
- **Credentials** in examples are placeholders only (`<YOUR_API_KEY>`). The write-time checks (D09, DW-02) refuse real-looking secrets.
- Code wraps or scrolls inside its own block. The page never scrolls sideways. Copy buttons exist on each block.
- Syntax highlighting uses a highlighter the web app already depends on, if one exists (the code map, Phase 0, confirms). Otherwise a small build-time highlighter is added in Phase 4, with its cost recorded.
- No live API explorer or "try it" in this plan.

## Why

A wrong example is worse than none: the owner and agents copy them. Stripe's examples are trusted because they are generated from the contract.
