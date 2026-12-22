# Contract

## Roster (8 employees)
| # | Employee | Role | Routine |
|---|---|---|---|
| 1 | hr-chief-of-staff | Project Manager (Chief of Staff) | hr-daily-audit-and-brief |
| 2 | talent-sourcer | Lead Researcher / Candidate Sourcer | sourcing-sweep |
| 3 | resume-parser | Data Parser (Resume Intake) | resume-intake |
| 4 | jd-outreach-writer | Content Writer (JDs and Outreach) | draft-jd-and-outreach |
| 5 | pipeline-manager | Campaign Builder / Pipeline Manager | pipeline-update |
| 6 | onboarding-coordinator | Onboarding Tracks | onboarding-tracks |
| 7 | hr-analyst | Performance Analyst | funnel-metrics |
| 8 | compliance-auditor | Technical Auditor / Data Quality | data-and-bias-audit |

## Who writes what
- The Google Sheet is the database. Tabs: `Ledger` (one row per task), `Outputs` (full work), `Chat` (history), `Hiring` (candidates, open roles and new hires added by the Boss).
- Ledger columns: Task ID | Timestamp | Assigned By | Agent Name | Task Description | Priority | Status | Output / Result Link | Completion Time, then Task Title | Deadline | Started At | Blocked Reason | KPIs.
- Only `apps-script/Code.gs` writes to the Sheet. The daily run and the dashboard call it with a secret.
- Every number on the website, in the reports and in the chat comes from `dashboard/metrics.js`. The email counts the same rows with the same rules in `apps-script/Code.gs`, and a test compares the two.

## Statuses
Queued -> In Progress -> Completed, or Blocked with a reason. The Boss can send a blocked task back to Queued with a note. A task that was interrupted can be started again.

## Guardrails
1. Outbound actions (send, post, submit, publish, spend) are held for the owner.
2. Candidate names become initials, and emails and phone numbers are removed, before anything leaves `data/`.
3. Secrets live only in environment variables.
