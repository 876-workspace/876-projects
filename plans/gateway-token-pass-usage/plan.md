# Vercel Token Pass usage in the ring and sheet

Project: PROJ
Goal: Accurate usage readings for every account

## Summary

The usage ring and sheet had no reading for the Vercel AI Gateway account. The install on powerhouse had lost its usage source, so the daemon asked ChatGPT Codex for the usage instead. The settings were restored by hand on 2026-12-24 and the readings now match the gateway. This plan stops the settings being lost again and corrects how the reading is named.

## How Token Pass works

Read on 2026-12-24 from https://vercel.com/docs/ai-gateway/token-pass and its billing page (updated 2026-12-17).

| | Token Pass, $5 a month | Token Pass Plus, $20 a month |
| --- | --- | --- |
| Allowance | One monthly allowance shared by all featured models | Twice the usage per model |
| Window | Fixed 5 hours, 20% of the allowance, starts on the first featured-model request when none is active | None |
| Reset | Start of the billing period | Same |

`GET https://ai-gateway.vercel.sh/v1/credits` returns the amounts. With no active window it answers `"window":{"limit":"1","resets_at":null,"started_at":null,"used":"0"}`.

## Phases

| Phase | Name | Brief |
| --- | --- | --- |
| 1 | Token Pass window, account name and install settings | briefs/01-token-pass-window-account-name-and-install-settings.md |

## Issues

- PROJ-1238: install settings
- PROJ-1239: window and account name

## Decisions

- [Name of an idle Token Pass window](decisions/D01-idle-token-pass-window.md)

## Verification

- The test files named in the Brief, and the typecheck of `sdk`, `cli` and the web app.
- After the release, the stored rows for the account match `GET /v1/credits`, and the window row is `five_hour`.
