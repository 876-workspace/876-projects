# Split stages (index; D16)

Recommendation only; each stage is started by the user. The orchestrator runs them in order.

| Brief | Stage | Starts when |
| --- | --- | --- |
| [S0](S0-ai-sized-views.md) | Sparse checkouts, read-only mirrors and per-product agent routing | Any time (no code moves) |
| [S2](S2-pin-one-product.md) | One product consumes `@876/*` by version inside the monorepo | Phases 06–12 live; L19 and L10 done |
| [S3](S3-extract-a-product.md) | A product moves to its own repository | S2 stable for two releases; L08, L09 done |
| [S4](S4-extract-a-service.md) | A service and its SDK move together | Its cadence or team differs from the platform's |

Stage 1 (release in place) is Phases 06–12.
