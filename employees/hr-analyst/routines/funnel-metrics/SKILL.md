---
name: funnel-metrics
description: Scheduled routine of hr-analyst. Count the hiring numbers and say what to do about them.
metadata:
  internal: true
---

# funnel-metrics

Fires weekdays at 15:00 Europe/Riga.

1. If a file named PAUSED exists in the agency folder, stop.
2. If the run already happened today, stop.
3. Count people per stage, per role and per source.
4. Compare the shortlisted people of each role with its openings that are not filled yet.
5. Name the problem and the next step when a role has fewer shortlisted people than openings, when more than 40 percent score below 50, or when the same skill is missing most often.
6. Write data/out/hiring_numbers.md and log the run.

Log line (one per run, no names, emails, phone numbers or URLs):
`node --env-file-if-exists=.env scripts/runlog.mjs --agent hr-analyst --task "<one-line summary>" --status <ok|partial|failed>`

## Corrections
