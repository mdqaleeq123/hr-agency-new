---
name: onboarding-tracks
description: Scheduled routine of onboarding-coordinator. Give every new hire a dated plan for the first 90 days.
metadata:
  internal: true
---

# onboarding-tracks

Fires weekdays at 12:00 Europe/Riga.

1. If a file named PAUSED exists in the agency folder, stop.
2. If the run already happened today, stop.
3. Read the new hires with their first day, role and manager.
4. Write a checklist with real dates: before day 1, day 1, days 2 to 30, 31 to 60 and 61 to 90, with a talk on day 30, 60 and 90.
5. Use the skills of the role for the first real task and for practice.
6. Write data/out/onboarding.md and log the run. A welcome message is only a draft.

Log line (one per run, no names, emails, phone numbers or URLs):
`node --env-file-if-exists=.env scripts/runlog.mjs --agent onboarding-coordinator --task "<one-line summary>" --status <ok|partial|failed>`

## Corrections
