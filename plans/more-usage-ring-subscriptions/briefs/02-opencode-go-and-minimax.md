# OpenCode Go and MiniMax

## Objective

An OpenCode Go account shows its five-hour, weekly and monthly limits, and a MiniMax M Plan its five-hour and weekly ones.

## Scope

New readers `opencode-go.ts` and `minimax.ts` in `cli/src/daemon/ai-readers/`, with recorded answers in `cli/src/daemon/__fixtures__/usage/`.

## Requirements

### 1. OpenCode Go

`GET https://opencode.ai/inference/go/v1/usage` with `Authorization: Bearer <Go key>`. The documented answer:

```json
{
  "usage": {
    "rolling": { "status": "ok", "percent": 30, "resetsAt": "2026-11-21T15:00:00.000Z" },
    "weekly": { "status": "rate-limited", "percent": 100, "resetsAt": "2026-11-23T00:00:00.000Z" },
    "monthly": { "status": "ok", "percent": 50, "resetsAt": "2026-12-01T00:00:00.000Z" }
  }
}
```

| Answer | Limit |
| --- | --- |
| `rolling` | `five_hour`, `rolling`, 300 minutes |
| `weekly` | `weekly`, `fixed`, 10080 minutes |
| `monthly` | `monthly`, `billing` |
| `status: "rate-limited"` | `exhausted` |

- Before the first use, `rolling` has 0 percent and a reset five hours from now that moves with every read. Leave out the reset when the percentage is 0, so that the reading does not change each time.
- 401 is `key-refused`. 403 with `EntitlementError` is `no-plan`.
- The percentage is a whole number. Do not add decimals.
- The answer does not name the plan. Ask for it while connecting: Go, Go Plus or Go Teams. It is stored as `from: "entered"`.
- When the `opencode` tool on the same machine uses this account, link its install, so that launches with OpenCode Go models see the limit. Models of the `opencode` provider that are free do not count against it. Use the model's provider key, and do not open OpenCode's sign-in data.

### 2. MiniMax

`GET https://api.minimax.io/backend/account/token_plan/remains_percent` with `Authorization: Bearer <M Plan key>`. The region China uses another host. Offer it only if MiniMax's Chinese page documents the same address.

| Answer, in `model_remains[0]` | Limit |
| --- | --- |
| `current_interval_used_percent` such as `"8%"`, `end_time` in milliseconds | `five_hour`, `rolling`, 300 minutes |
| `current_weekly_used_percent`, `weekly_end_time` | `weekly`, `rolling`, 10080 minutes |
| Status 1, 2, 3 | `available`; `exhausted`; no such limit, so leave it out |

- The name `general` is the whole account. Any other `model_name` becomes `covers` models.
- `current_*_total_percent` can differ from 100. The used share is used ÷ total × 100.
- The answer can be HTTP 200 with an error: `base_resp.status_code` 1016 is `key-refused`, 1003 is `no-plan`, any other number except 0 is `unexpected-answer`.

### 3. Both

- One request per read, at the normal interval, with a time limit of 10 seconds.
- 429 is `rate-limited`, with `nextTryAt` from `Retry-After`. 5xx is `provider-down`.
- Unknown fields are ignored. A missing or odd known field is `unexpected-answer`, and no limit is stored from that answer.

## Out of scope

Token use of OpenCode sessions. It belongs to the plan "AI usage and cost accounting".

## Verification

- Each reader with the documented answer, a spent limit, an idle window, a refused key, no plan, an error inside HTTP 200, and an odd field.
- The usage ring model with an OpenCode Go account: the fullest of three limits.
- Typecheck of `cli` and `sdk`.

## Deliverables

The code, the tests, a changeset, and `plans/more-usage-ring-subscriptions/reports/02-opencode-go-and-minimax.md`.
