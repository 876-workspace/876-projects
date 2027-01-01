/** One named part of the live view: where it is, what it says and why. */
export type Part = {
  id: string
  name: string
  /** Fixed: the owner refers to parts by it, wherever they move. */
  number: number
  /** First match inside the stage gets the number. */
  selector: string
  shows: string
  source: string
  why: string
  /** Easy to misread, or only there some of the time. */
  note?: string
  /** Dropped in the redesign; it stays listed so the numbers never change. */
  removed?: boolean
}

export type PartGroup = { title: string; parts: Part[] }

const CARD = 'article.live-delivery'

/** Describes what the live view does today, read from its code. */
export const PART_GROUPS: PartGroup[] = [
  {
    title: 'Around the cards',
    parts: [
      {
        id: 'person',
        number: 1,
        name: 'Person',
        selector: '[data-testid="user-heading"] > h2',
        shows: 'The picture and name of the person whose agents these are.',
        source: 'The profile of the user who started each session.',
        why: 'Separates your agents from the rest of the organization.',
      },
      {
        id: 'project',
        number: 2,
        name: 'Project name',
        selector: '[data-testid="group-project"]',
        shows: 'The project the cards below belong to.',
        source: 'The project of each session.',
        why: 'Groups a person’s work by project.',
        note: 'With more than one project or machine, each pair gets its own line above its cards.',
      },
      {
        id: 'machine-heading',
        number: 3,
        name: 'Machine',
        selector: '[data-testid="group-machine"]',
        shows: 'The computer the sessions below run on, and if it is offline.',
        source: 'The lead session’s machine.',
        why: 'Tells you where the work is running.',
      },
      {
        id: 'person-counts',
        number: 37,
        name: 'Running and stalled',
        selector: '[data-testid="group-counts"]',
        shows: 'How many of this person’s agents are running or stalled.',
        source: 'The state of each session.',
        why: 'The size of the work at a glance.',
        note: '"Running" includes the lead agents; the count on a card does not. "Stalled" counts lead agents only.',
      },
    ],
  },
  {
    title: 'Card, top line',
    parts: [
      {
        id: 'issue',
        number: 4,
        name: 'Issue number',
        selector: `${CARD} > header > span:first-child > span:first-child`,
        shows: 'The Issue being worked on now, or "No Issue yet".',
        source:
          'The open Issue of the live agent heard from last, which can be a worker’s.',
        why: 'The link back to the planned work. It opens the Issue.',
        note: 'It can change while the card is open, as different workers report.',
      },
      {
        id: 'status',
        number: 5,
        name: 'Status',
        selector: '[data-testid="card-status"]',
        shows:
          'The stage of the work: Planning, Implementing, Verifying or Reviewing. Or Waiting on you, Blocked, Stuck, Idle, Queued, Done or Stopped.',
        source: 'The stage the lead declared, unless something is wrong.',
        why: 'Says what kind of work is going on, and if it needs you.',
        note: 'It used to say only "Working". The agent sets the stage itself, so it can be out of date.',
      },
      {
        id: 'milestones',
        number: 24,
        name: 'Latest result',
        selector: '[data-testid="latest-milestone"]',
        shows:
          'The newest result: Plan ready, PR open, Verified, Check failed, Merged or Deployed.',
        source: 'Records in 876, not the agent’s word.',
        why: 'Proof of progress, with a link to it.',
      },
      {
        id: 'duration',
        number: 6,
        name: 'Run time',
        selector: '[data-testid="run-duration"]',
        shows: 'How long the run has been going, or how long it took.',
        source: 'The time since the lead session started.',
        why: 'Makes unusually long runs stand out.',
        note: 'It counts from the start of the session, not time spent working.',
      },
      {
        id: 'expand',
        number: 7,
        name: 'Open details',
        selector: `${CARD} > header > button`,
        shows: 'Opens and closes everything under "Card, details".',
        source: 'A control, not data.',
        why: 'Keeps the closed card short.',
      },
    ],
  },
  {
    title: 'Card, main part',
    parts: [
      {
        id: 'title',
        number: 8,
        name: 'Title: Goal or session name',
        selector: '[data-testid="agent-title"]',
        shows:
          'The Goal’s name for an orchestrator with a Goal, else the session’s own name.',
        source: 'Goal, then session, Brief or task title.',
        why: 'Says what the work is for.',
        note: 'It opens the lead session under the list. The Issue opens from its number.',
      },
      {
        id: 'launched-by',
        number: 9,
        name: 'Launched by',
        selector: '[data-testid="launched-by"]',
        shows: 'The session that started this orchestrator.',
        source: 'Recorded when one orchestrator launches another.',
        why: 'Connects orchestrators that have cards of their own.',
      },
      {
        id: 'lead',
        number: 10,
        name: 'Lead agent: model and tool',
        selector: '[data-testid="agent-model"]',
        shows:
          'The model leading the run, such as Claude Opus 5.5, with the icon of its tool, such as Claude Code.',
        source: 'The lead session’s model and harness.',
        why: 'Says who is in charge of the run.',
        note: 'This is only the lead. Workers can use other models.',
      },
      {
        id: 'effort',
        number: 11,
        name: 'Reasoning effort',
        selector: '[data-testid="agent-reasoning"]',
        shows:
          'How hard the model is set to think: Low, Medium, High and so on.',
        source: 'The lead session’s effort setting.',
        why: 'Explains part of its speed and cost.',
      },
      {
        id: 'open-session',
        number: 12,
        name: 'Open session',
        selector: `${CARD} button[title="Open session"]`,
        removed: true,
        shows: 'It opened the lead session under the list.',
        source: 'A control, not data.',
        why: 'Removed: the title (8) opens the session now.',
      },
      {
        id: 'avatars',
        number: 13,
        name: 'Worker icons',
        selector: `${CARD} span:has(+ [data-testid="agent-rollup"])`,
        shows:
          'The logos of the models of the first four workers, each with a live dot, then "+N".',
        source: 'Every agent under the lead, without replaced attempts.',
        why: 'Shows the size and mix of the team.',
        note: 'The first four are not always the four that are running.',
      },
      {
        id: 'rollup',
        number: 14,
        name: 'Worker counts',
        selector: '[data-testid="agent-rollup"]',
        shows:
          'Workers running and done. An amber count joins them only when a worker stopped or went quiet.',
        source: 'Every agent under the lead, one state each.',
        why: 'The size of the work, and if any of it needs you.',
        note: '"Done" covers the whole run, so it keeps growing. Queued workers and failed launches show when the card is opened.',
      },
      {
        id: 'attention',
        number: 15,
        name: 'Needs you',
        selector: `${CARD} p[role="status"].rounded-xl`,
        removed: true,
        shows: 'It showed what the lead was waiting for, in a colored box.',
        source: 'The stage the lead declared, which was often out of date.',
        why: 'Removed because it was rarely right.',
      },
      {
        id: 'access',
        number: 16,
        name: 'Access requests',
        selector: 'section[aria-label="Pending access requests"]',
        removed: true,
        shows: 'It listed permissions that workers had asked for.',
        source: 'Requests of the run, often already settled.',
        why: 'Removed because it was rarely right. A plan step still says "Needs you".',
      },
      {
        id: 'progress',
        number: 17,
        name: 'To-do progress',
        selector: 'section[aria-label="Implementation tasks"]',
        shows: 'Finished steps out of all steps, one block each.',
        source: 'The lead’s own to-do list.',
        why: 'A rough sense of how far along the run is.',
        note: 'It counts the lead’s to-dos, not Issues, phases or workers.',
      },
      {
        id: 'activity',
        number: 18,
        name: 'Doing now',
        selector: `${CARD} [data-testid="card-footer"] [data-testid="agent-current-task"]`,
        shows:
          'The step the lead is on. Without one, "Coordinating N workers" or "Idle".',
        source: 'The step in progress on the lead’s own to-do list.',
        why: 'Says what the work is, in words a person wrote for people.',
        note: 'It used to show the last command the agent ran, which could be hours old.',
      },
      {
        id: 'synced',
        number: 19,
        name: 'Synced',
        selector: '[data-testid="last-sync"]',
        shows: 'How long ago 876 last recorded activity from the lead session.',
        source: 'The lead session’s last activity time.',
        why: 'Hints at whether the lead has gone quiet.',
        note: 'It is not when this page refreshed (that is every 30 seconds), and it ignores workers. "Synced 7m ago" can sit on a card whose workers are busy right now.',
      },
    ],
  },
  {
    title: 'Card, details',
    parts: [
      {
        id: 'session-name',
        number: 20,
        name: 'Session name',
        selector: '[data-testid="session-title"]',
        shows: 'The lead session’s own name.',
        source: 'The session, Brief or task title.',
        why: 'Keeps the name when the Goal takes the title’s place.',
      },
      {
        id: 'goal-summary',
        number: 38,
        name: 'Goal summary',
        selector: '[data-testid="goal-summary"]',
        shows: 'What the Goal is for, in one to three sentences.',
        source: 'The summary of the Goal in the title.',
        why: 'Says what the whole run is working toward.',
        note: 'Only there when the run has a Goal with a summary. The Summary (25) is the lead’s own text about its session.',
      },
      {
        id: 'summary',
        number: 25,
        name: 'Summary',
        selector: `${CARD} .live-delivery-expand > p:not([data-testid])`,
        shows: 'The lead’s own description of its work.',
        source: 'The session summary.',
        why: 'Context in the agent’s words.',
      },
      {
        id: 'stages',
        number: 23,
        name: 'Stages',
        selector: 'ol[aria-label="Run stages"]',
        removed: true,
        shows: 'It listed the stages so far in a row of its own.',
        source: 'Each stage the lead has declared.',
        why: 'Merged into the status (5), which now shows the current stage.',
      },
    ],
  },
  {
    title: 'Plan and workers',
    parts: [
      {
        id: 'earlier-steps',
        number: 26,
        name: 'Earlier steps',
        selector: 'ol[aria-label="Plan steps"] > li:not([data-status])',
        shows: 'Finished steps at the start of the plan, folded away.',
        source: 'The same to-do list.',
        why: 'Keeps the step in progress near the top.',
      },
      {
        id: 'step',
        number: 27,
        name: 'Plan step',
        selector: 'ol[aria-label="Plan steps"] > li[data-status="current"]',
        shows: 'One step, its state, and the workers on it.',
        source: 'The lead’s to-do list, linked to the workers it started.',
        why: 'Connects the plan to who is doing it.',
        note: 'The same to-do list as the progress bar. Without workers it shows as a plain to-do list.',
      },
      {
        id: 'worker-name',
        number: 28,
        name: 'Worker name',
        selector: '[data-testid="worker-title"]',
        shows: 'What this worker was given to do.',
        source: 'Its Brief or Issue title, shortened.',
        why: 'Tells workers apart by their work.',
      },
      {
        id: 'worker-role',
        number: 41,
        name: 'Role',
        selector: '[data-testid="agent-role"]',
        shows:
          'What the agent was launched as: Implementer, Reviewer, Researcher, Planner, Verifier, Documenter or a type of your own.',
        source: 'The agent type chosen at launch.',
        why: 'Tells builders from reviewers at a glance.',
      },
      {
        id: 'worker-model',
        number: 29,
        name: 'Worker tool, model and effort',
        selector: '[data-testid="worker-meta"]',
        shows: 'The tool’s icon, the model and its reasoning effort.',
        source: 'The worker’s session.',
        why: 'Shows which model each job went to.',
      },
      {
        id: 'worker-status',
        number: 30,
        name: 'Worker status',
        selector: '[data-testid="row-status"]',
        shows:
          'One sentence: what it is doing, for how long, on which machine, and why it stopped.',
        source: 'The worker’s state, end reason, report and machine.',
        why: 'Shows who is running, where, and who needs help.',
      },
      {
        id: 'machine',
        number: 21,
        name: 'Machine',
        selector: '[data-testid="row-machine"]',
        shows: 'The computer this worker runs on, inside its status sentence.',
        source: 'The machine of the worker’s session.',
        why: 'Workers can run on another machine than the lead.',
        note: 'The lead’s machine is in the line above the cards (3).',
      },
      {
        id: 'attempts',
        number: 31,
        name: 'Takeover',
        selector: '[data-testid="takeover"]',
        shows:
          'Who had this work before, as logos in order, and why the last one stopped. Or which try this is, for the same model.',
        source: 'Earlier sessions on the same Brief, task or Issue.',
        why: 'The work was not done by one agent from start to finish.',
        note: 'The worker’s details list every attempt. Takeovers between orchestrators are not shown yet.',
      },
      {
        id: 'worker-details',
        number: 32,
        name: 'Worker details',
        selector: '[data-testid="row-details"]',
        shows: 'Task, end message, to-dos and earlier attempts.',
        source: 'The worker’s session.',
        why: 'Everything that would crowd the row.',
        note: 'Opens with the arrow on a worker.',
      },
      {
        id: 'launch-failures',
        number: 33,
        name: 'Failed launches',
        selector: '[data-testid="launch-failures"]',
        shows: 'Workers that never got going, grouped by cause, with Retry.',
        source: 'Sessions that ended before doing any work.',
        why: 'Lets you start the lost work again.',
      },
      {
        id: 'finished',
        number: 34,
        name: 'Finished and earlier',
        selector: '[data-testid="finished-agents"]',
        shows: 'Workers that are done, and older attempts, folded away.',
        source: 'The same workers that are in the counts.',
        why: 'Keeps the list to what matters now.',
      },
      {
        id: 'runtime',
        number: 22,
        name: 'Tool, files and tokens',
        selector: '[data-testid="runtime-activity"]',
        shows: 'The tool in use, last activity, files touched and tokens used.',
        source: 'What the agent’s tool reports while it runs.',
        why: 'The technical detail for a closer look.',
      },
      {
        id: 'stop-candidate',
        number: 39,
        name: 'Can be stopped',
        selector: '[data-testid="stop-candidate-badge"]',
        shows: 'That the machine thinks this agent is finished or hung.',
        source: 'The machine’s own check of its agents.',
        why: 'Points to an agent that only takes up memory.',
        note: 'Only there when the machine reports one.',
      },
      {
        id: 'quota-end',
        number: 40,
        name: 'Out of quota',
        selector: '[data-testid="quota-end"]',
        shows: 'Which usage limit stopped the agent, and when it resets.',
        source: 'The end reason of the session and the account’s limits.',
        why: 'Says when the work can go on.',
        note: 'In the details of an agent that stopped for this reason.',
      },
    ],
  },
  {
    title: 'Working outside 876',
    parts: [
      {
        id: 'handoff',
        number: 35,
        name: 'Cloud agent card',
        selector: '[data-testid="handoff-card"]',
        shows: 'Work given to an agent that 876 cannot watch, and its phase.',
        source: 'The handoff, and what that agent reports.',
        why: 'Keeps work outside 876 in the same view.',
      },
      {
        id: 'handoff-status',
        number: 36,
        name: 'Last update',
        selector: '[data-testid="handoff-status"]',
        shows: 'When the cloud agent last said something, or what blocks it.',
        source: 'Its last report.',
        why: 'Silence is the only warning there is for these agents.',
        note: 'It never says "running", because 876 cannot know.',
      },
    ],
  },
]

export const PARTS: Part[] = PART_GROUPS.flatMap((group) => group.parts)

/** The smallest named part around an element. */
export function partAt(target: Element, stage: Element): Part | null {
  let best: { part: Part; element: Element } | null = null
  for (const part of PARTS) {
    const element = target.closest(part.selector)
    if (!element || !stage.contains(element)) continue
    if (!best || best.element.contains(element)) best = { part, element }
  }
  return best?.part ?? null
}
