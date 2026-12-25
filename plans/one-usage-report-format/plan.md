# One usage report format

Project: PROJ
Issue: PROJ-1330
Goal: One report format for machines and AI accounts

## Summary

Each machine describes its AI accounts in one JSON document: who the account belongs to, which limits it has, how much is used, and whether the last read worked. The server, the usage ring, Fleet, the command line and agents all read that document. Adding a provider means writing one reader and one plan entry.

This plan changes the data under the usage ring. It does not change how the ring looks.

## What exists today

Checked on 2026-12-25 at `eea714391`.

| Part | Today | Problem |
| --- | --- | --- |
| Transport | JSON to `POST /delivery/limit-snapshots`, checked by `limitSnapshotInputSchema` | The shape is loose, not the format. A second request beside the heartbeat |
| Heartbeat | One JSON document a minute per machine with facts, tools and processes; parts are sent only when they change | Holds everything except AI accounts |
| Names of windows | Free text: `five_hour`, `300m`, `credits`, `balance`, `total_used`, `successful_turn`, `unknown` | A window, a balance and a test result share one field |
| Amounts | `Float`; percent, dollars and counts in the same columns | Not exact; the unit is free text |
| Vercel gateway | Recognised by `rawId` values such as `vercel-gateway:pass` | Special code in the SDK and web app |
| Failed read | `unreadableReason` on each old reading | An account that was never read has no place for its reason |
| Expected limits | `buckets.json` in the CLI, and `AiPlan.buckets` in the catalog | Two lists of the same facts |
| Readers | One function with a branch per tool | Each branch builds rows its own way |

So the data is already JSON. What is missing is one exact and predictable shape.

## The document

A machine's heartbeat gets one more part, `ai`:

```json
{
  "ai": {
    "accounts": [
      {
        "ref": "420a87…",
        "provider": "anthropic",
        "tool": "claude",
        "plan": { "label": "Max", "from": "detected" },
        "read": { "at": 1798136427, "result": "ok" },
        "limits": [
          {
            "key": "five_hour",
            "covers": { "kind": "account" },
            "period": { "kind": "rolling", "minutes": 300, "resetsAt": 1798138800 },
            "amount": { "unit": "percent", "used": "88" },
            "state": "available"
          },
          {
            "key": "weekly",
            "covers": { "kind": "account" },
            "period": { "kind": "fixed", "minutes": 10080, "resetsAt": 1798156800 },
            "amount": { "unit": "percent", "used": "77" },
            "state": "available"
          }
        ]
      },
      {
        "ref": "bfb1f0…",
        "provider": "vercel",
        "tool": "codex",
        "plan": { "label": "Token Pass", "from": "detected" },
        "read": { "at": 1798136430, "result": "ok" },
        "limits": [
          {
            "key": "monthly",
            "covers": { "kind": "account" },
            "period": { "kind": "billing", "resetsAt": 1800345600 },
            "amount": { "unit": "money", "currency": "USD", "used": "1.00", "limit": "5.00" },
            "state": "available"
          }
        ],
        "balances": [{ "key": "credits", "currency": "USD", "amount": "0.00" }]
      },
      {
        "ref": "a77db3…",
        "provider": "anthropic",
        "tool": "claude",
        "read": {
          "at": 1798136421,
          "result": "failed",
          "reason": "unexpected-answer",
          "lastOkAt": 1798078593
        }
      }
    ],
    "unchanged": [{ "ref": "bc254b…", "at": 1798136425 }]
  }
}
```

## Compared with the first proposal

An earlier proposal described a versioned telemetry protocol. It had the right aims: one language, exact money, clear errors, and states that are never mixed up. This plan keeps those and is smaller.

| Proposal | Here | Why |
| --- | --- | --- |
| `schemaVersion` and an envelope with report id and reporter | Part of the heartbeat | The repository has no version fields before launch. The heartbeat knows the machine, and already drops parts that an older server does not accept |
| New capability registry | `AiPlan.buckets` in the catalog | It already lists the limits of each plan with their windows |
| Sends `availability`, `blockingLimits`, `remaining` and `capacity: 100` | Calculated in one SDK function | A sent result can disagree with the facts beside it |
| Alias, label and capabilities in every report | Not sent | They change rarely and have their own place |
| A type of message per topic | One document per machine | Fewer requests, and the parts that did not change are left out |
| A report for token use and cost | Not here | That is usage of work, in the plan "AI usage and cost accounting" |
| Eleven phases, compatibility layer | Six phases, old shape removed | There are no outside users yet |

## Decisions

- [Usage readings travel in the heartbeat](decisions/D01-usage-readings-travel-in-the-heartbeat.md)
- [Shape of a limit](decisions/D02-shape-of-a-limit.md)
- [Reports carry facts and not conclusions](decisions/D03-reports-carry-facts-and-not-conclusions.md)
- [Expected limits come from the plan catalog](decisions/D04-expected-limits-come-from-the-plan-catalog.md)
- [Reasons for a failed read](decisions/D05-reasons-for-a-failed-read.md)
- [Provider, tool, plan and account are separate](decisions/D06-provider-tool-plan-and-account-are-separate.md)

## Phases

| Phase | Name | Issues | Brief |
| --- | --- | --- | --- |
| 1 | Report contract | PROJ-1331 | briefs/01-report-contract.md |
| 2 | Storage and heartbeat | PROJ-1332, PROJ-1333 | briefs/02-storage-and-heartbeat.md |
| 3 | Provider readers | PROJ-1334, PROJ-1335 | briefs/03-provider-readers.md |
| 4 | Screens, launches and agents | PROJ-1331 | briefs/04-screens-launches-and-agents.md |
| 5 | Command output | PROJ-1336 | briefs/05-command-output.md |
| 6 | Usage report reference | PROJ-1337 | briefs/06-usage-report-reference.md |

Each phase needs the one before it. Claude Duet writes Phases 1 to 5. The orchestrator reviews, merges, releases and writes Phase 6.

## Risks

- **The ring was made reliable a few days ago.** Phase 4 compares its output with recorded data before and after, and changes no look.
- **Launch advice reads the same data.** A wrong conversion could hide a spent account. Phase 4 has a table of cases for it.
- **Old tools meet the new server.** Between the API release and the rebuild of the tools, old daemons send to an address that is gone. Readings are then up to that much older, and nothing is lost for good.
- **The plan "AI usage and cost accounting" edits `usage-readers.ts` too.** It moves the parts about token use out of that file. This plan changes only the parts about limits.

## Verification

- Each phase runs the test files its Brief names and the typecheck of the packages it touches.
- After the release: each account shows the same limits as before, `POST /delivery/limit-snapshots` gets no traffic, and the number of requests per machine and hour is lower than before.
