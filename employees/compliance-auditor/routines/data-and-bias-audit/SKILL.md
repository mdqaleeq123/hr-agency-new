---
name: data-and-bias-audit
description: Scheduled routine of compliance-auditor. Find wrong or missing data and unfair words in job ads before they reach a candidate or a decision.
metadata:
  internal: true
---

# data-and-bias-audit

Fires weekdays at 16:00 Europe/Riga.

1. If a file named PAUSED exists in the agency folder, stop.
2. If the run already happened today, stop.
3. Check every candidate for a full email address, a phone number, a place and skills, and look for people who are on the list twice.
4. Compare the work years a CV claims with the years its dates add up to.
5. Read every job ad for words about age, gender or origin, for missing pay, and for foreign languages without a reason.
6. Write data/out/audit_report.md: where, what was found, what to do. Log status partial when there is something to check, ok when there is not.

Log line (one per run, no names, emails, phone numbers or URLs):
`node --env-file-if-exists=.env scripts/runlog.mjs --agent compliance-auditor --task "<one-line summary>" --status <ok|partial|failed>`

## Corrections
