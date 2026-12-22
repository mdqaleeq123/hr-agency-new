---
name: pipeline-update
description: Scheduled routine of pipeline-manager. Score every candidate for every open role and keep each one in the right stage.
metadata:
  internal: true
---

# pipeline-update

Fires weekdays at 11:00 Europe/Riga.

1. If a file named PAUSED exists in the agency folder, stop.
2. If the run already happened today, stop.
3. Score each candidate for each open role: up to 70 points for needed skills, up to 20 for good-to-have skills, 10 for enough years.
4. Keep the best role of each candidate.
5. Give the stage: 75 or more is Shortlisted, 50 to 74 is Screening, below 50 is Talent pool. A hired person is Hired.
6. Write the ranked list with the missing skills and the next step, save data/out/pipeline.csv, and log the run.

Log line (one per run, no names, emails, phone numbers or URLs):
`node --env-file-if-exists=.env scripts/runlog.mjs --agent pipeline-manager --task "<one-line summary>" --status <ok|partial|failed>`

## Corrections
