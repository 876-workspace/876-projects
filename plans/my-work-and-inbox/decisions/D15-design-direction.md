# Design direction for My Work and Inbox

## Context

Owner, 2026-12-15: the overhaul must look much better, not only work differently. The phone screenshots show these problems:

- four tall stat cards
- a full-size "No dependencies to resolve." card
- empty and turned-off sections still taking space
- one-line rows that cut titles at about 20 characters and repeat the project key
- a giant empty capture card

Earlier owner direction:

- native phone style: large titles, iMessage and Apple Games style section headers, separated list rows
- adaptive components that keep the phone and desktop logic in one place
- skeletons shaped like the content
- low-end Android phones on the PWA are the main market

## Decision

- **Headline**: one wrapping row of small tappable chips (for example "3 need you", "7 in progress", "2 overdue", "1 agent running"). Each chip opens the filtered view. A chip with a zero count is hidden.
- **Rows**: two lines.
  - Line 1: the title, wrapped to at most two lines, never cut at 20 characters.
  - Line 2, muted: key, then status icon and label, priority icon, due date if any, and an agent badge if an agent works on it.
  - The project key is not repeated when the Issue key already shows it.
- **Sections**: a small header with a count and a "See all" link. Show at most 5 rows, then "See all". Empty sections are hidden. When every section is empty, the page shows one calm message ("You're clear for today"), with no grid of empty boxes.
- **Inbox rows**:
  - avatar or agent icon, a bold title while unread, the reason as small text, and a relative time
  - swipe right to mark done and swipe left to snooze on the phone
  - hover actions on desktop
  - grouped items show a count bubble
- **Empty Inbox**: one line and an illustration-free icon, no card frame.
- **Agent badges** use the seven states (D07), each with a distinct icon and colour from the existing theme tokens. No new tokens.
- **Motion and loading**: content-shaped skeletons for every view. View switches keep the scroll position per view.
- Use the existing design-system primitives (`Page`, `ResourceToolbar`, `ViewHeading`, `Badge`, insight tiles) and adaptive components. Check `src/design-system/` before adding anything.
- Every UI phase attaches a 390 px phone and a 1440 px desktop screenshot, light and dark, to its report. The orchestrator compares them with this Decision before merging.

## Consequences

This is design work. It goes to Duet or the owner, never to Codex cloud (repository rule).
