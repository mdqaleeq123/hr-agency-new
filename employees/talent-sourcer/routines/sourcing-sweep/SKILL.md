---
name: sourcing-sweep
description: Scheduled routine of talent-sourcer. Make a plan for each open role: who to look for, search words, and where to look.
metadata:
  internal: true
---

# sourcing-sweep

Fires weekdays at 09:00 Europe/Riga.

1. If a file named PAUSED exists in the agency folder, stop.
2. If the run already happened today, stop.
3. Read each open role: title, place, needed and good-to-have skills, years.
4. Write an exact search and a wider search for each role.
5. List where to look, for the place of that role.
6. Say what to do this week, with 25 people at most.
7. Write data/out/sourcing_plan.md and log the run. The last live job search of the Boss is repeated in the same daily run.

Log line (one per run, no names, emails, phone numbers or URLs):
`node --env-file-if-exists=.env scripts/runlog.mjs --agent talent-sourcer --task "<one-line summary>" --status <ok|partial|failed>`

## Corrections
