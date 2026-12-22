---
name: hr-daily-audit-and-brief
description: Scheduled routine of hr-chief-of-staff. Check all 7 other employees, keep the Google Sheet ledger current, and email the Boss one short report.
metadata:
  internal: true
---

# hr-daily-audit-and-brief

Fires weekdays at 18:00 Europe/Riga.

1. If a file named PAUSED exists in the agency folder, stop.
2. If the run already happened today, stop.
3. Repeat the Boss's last job search and finish every task that is still waiting.
4. Check today's row of each of the 7 employees: done, read this one, or not done.
5. List what the Boss has to do: blocked tasks, overdue tasks, reports to read and drafts to publish.
6. Write the daily check as the output of the own task, with the numbers of the day.
7. Confirm that each run produced a row in the Google Sheet. On a computer, rows that were not delivered wait in data/ledger-queue.jsonl (npm run flush).
8. Ask the Google Sheet to email the report. It goes to the owner's own address only.

Log line (one per run, no names, emails, phone numbers or URLs):
`node --env-file-if-exists=.env scripts/runlog.mjs --agent hr-chief-of-staff --task "<one-line summary>" --status <ok|partial|failed>`

## Corrections
