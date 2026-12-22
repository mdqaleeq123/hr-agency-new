---
name: resume-intake
description: Scheduled routine of resume-parser. Turn resumes into clear candidate records that the rest of the team can use.
metadata:
  internal: true
---

# resume-intake

Fires weekdays at 09:30 Europe/Riga.

1. If a file named PAUSED exists in the agency folder, stop.
2. If the run already happened today, stop.
3. Read every resume in data/resumes and every candidate from the Hiring page.
4. Take out the contact details, place, skills, education and work years (counted from the dates), and the years the person claims.
5. Write one record per person to data/out/candidates.json.
6. List what the Boss should check, such as a missing email or years that do not match.
7. Log the run with a count only, never with candidate details.

Log line (one per run, no names, emails, phone numbers or URLs):
`node --env-file-if-exists=.env scripts/runlog.mjs --agent resume-parser --task "<one-line summary>" --status <ok|partial|failed>`

## Corrections
