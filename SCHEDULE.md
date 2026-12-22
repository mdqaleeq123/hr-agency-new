# Schedule (Riga time, weekdays only)

Automatic runs: Vercel calls `api/daily.mjs`, which runs all 8 employees together, in dependency order, once every weekday between 14:00 and 15:00 (15:00 to 16:00 in summer). The times below apply only if each routine is scheduled separately in Claude Code.

No routine fires on a Sunday. The Chief of Staff runs last so it can audit everyone else's run.

| Employee | Routine | Fire time | Window | Period key |
|---|---|---|---|---|
| hr-chief-of-staff | hr-daily-audit-and-brief | 18:00 | 18:00 to 19:00 | local date |
| talent-sourcer | sourcing-sweep | 09:00 | 09:00 to 10:00 | local date |
| resume-parser | resume-intake | 09:30 | 09:30 to 10:30 | local date |
| jd-outreach-writer | draft-jd-and-outreach | 10:00 | 10:00 to 11:00 | local date |
| pipeline-manager | pipeline-update | 11:00 | 11:00 to 12:00 | local date |
| onboarding-coordinator | onboarding-tracks | 12:00 | 12:00 to 13:00 | local date |
| hr-analyst | funnel-metrics | 15:00 | 15:00 to 16:00 | local date |
| compliance-auditor | data-and-bias-audit | 16:00 | 16:00 to 17:00 | local date |

A second run on the same day does nothing, on the website and with `node scripts/run_all.mjs` (only `--force` runs it again). Tasks from the dashboard start at once; the daily run also picks up any that are still waiting.
