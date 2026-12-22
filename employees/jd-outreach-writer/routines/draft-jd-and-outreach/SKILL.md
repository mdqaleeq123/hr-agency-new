---
name: draft-jd-and-outreach
description: Scheduled routine of jd-outreach-writer. Write fair job ads and messages to candidates, held for the approval of the Boss.
metadata:
  internal: true
---

# draft-jd-and-outreach

Fires weekdays at 10:00 Europe/Riga.

1. If a file named PAUSED exists in the agency folder, stop.
2. If the run already happened today, stop.
3. Write one job ad per open role: the work, what is needed, what is good to have, the pay, and how to apply. Leave [square brackets] where only the Boss knows the answer.
4. Say what the law asks for: in Latvia an ad shows the employer, its registration number and the gross pay.
5. Write one short message for every candidate with a score of 50 or more. Use only skills that person really has.
6. Mark everything as a draft. Nothing is sent or published.
7. Log the run.

Log line (one per run, no names, emails, phone numbers or URLs):
`node --env-file-if-exists=.env scripts/runlog.mjs --agent jd-outreach-writer --task "<one-line summary>" --status <ok|partial|failed>`

## Corrections
