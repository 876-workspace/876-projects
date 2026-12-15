# My Work holds four views: Today, Inbox, Issues and Activity

## Context

My Work and the Inbox are separate pages today, and the Inbox lists captures only. The merged draft (ChatGPT, then Claude's review) proposed six views: Today, Inbox, Issues, Agents, Planner and Activity. Claude's review cut that to four (override O1). The owner adopted Claude's review as the baseline and kept the extras as optional work.

## Decision

- `/my-work` is the one personal workspace. It has four views:
  - **Today**: needs-you, in progress, delegated to my agents, due soon, completed today.
  - **Inbox**: notifications, the decisions waiting on me, and captures.
  - **Issues**: assigned to me, created by me or my agents, and following.
  - **Activity**: what I and my agents did, by day.
- Agent work is a Today section and an Issues filter, not a view of its own. The agenda (events and reminders) is a Today section.

## Rationale

Four views fit a 390 px phone and cover what the other tools offer (Linear, Asana, ClickUp, Plane). Live View already shows running agents in full.

## Alternatives considered

- Six views: Agents and Planner add little until there is real use, and they crowd the phone.
- A single scrolling page, as today: it is what the screenshots show as cluttered.

## Consequences

An Agents view and a Planner view are filed as later Issues (D14). They are added only if people use the Delegated section and the agenda heavily.
