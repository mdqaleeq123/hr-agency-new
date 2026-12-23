# HR Agency: 8 autonomous employees and a Boss Command Center

One Project Manager and seven specialists do HR work: they search live jobs, read resumes, score candidates, write job ads and post drafts, plan the first 90 days of new hires, count the hiring numbers and check the data. Every task is a row in a Google Sheet. The Boss uses a private website to assign tasks, watch them, read reports and chat with the team. A report is emailed every day.

Built on the folder format of [markfulton/ai-employees](https://github.com/markfulton/ai-employees).

## How it works

```
Boss -> dashboard (Vercel) -> api/ -> employee does the work -> Google Sheet
Vercel cron (weekdays)     -> api/daily.mjs -----------------> Google Sheet -> daily email
                    dashboard, reports, chat and email all read the same Sheet
```

| Part | Files |
|---|---|
| Employees | `employees/*/ROLE.md`, `lib/employees.mjs`, `scripts/agents.mjs`, `lib/jobs.mjs` (live job search), `lib/posts.mjs` (social posts) |
| Task life cycle | `lib/engine.mjs` |
| Sheets bridge | `scripts/sheet_bridge.mjs`, `apps-script/Code.gs` |
| Email bridge | `scripts/daily_brief.mjs`, `apps-script/Code.gs` |
| Dashboard bridge | `dashboard/`, `api/state.mjs`, `api/tasks.mjs`, `api/hiring.mjs` |
| Chat bridge | `api/chat.mjs`, `lib/chat.mjs`, `lib/parse.mjs` (understands the message), `lib/answers.mjs` (answers from the ledger) |
| 3D office on the Overview page | `office3d/office.js` is the source, `dashboard/office.js` is the packed file. It shows only what the ledger says |
| All numbers | `dashboard/metrics.js`, shared by the website, the chat and the reports |
| Installed roster | `.installed.json` |

Pages: **Overview** (what needs the Boss, team cards, latest activity), **Tasks** (assign, search, filter, try again), **Hiring** (candidates, open roles, new hires), **Jobs** (live job search for Latvia, Europe and remote), **Reports** (day, week or all time, charts, posts, candidates, CSV, PDF) and **Chat**.

The project starts with sample data: 4 candidates (one of them is already hired) and 2 open roles. Press **Remove all samples** on the Hiring page and add your own.

## Rules or AI model

By default the employees and the chat use built-in rules and templates, which cost nothing. If a task is outside what they can do, it becomes **Blocked** with the reason. If you set `ANTHROPIC_API_KEY`, they use Claude (Messages API, `claude-opus-5-6`) and fall back to the rules if it fails. That is paid per use. `MAX_AI_MESSAGES_PER_DAY` limits AI chat (default 100).

## Try it on your computer

Needs Node.js 22 or newer.

```bash
npm install
cp .env.example .env      # set BOSS_PASSWORD and a SESSION_SECRET of 16+ characters
npm start                 # http://localhost:4310
npm run run               # the daily run
npm test
```

Without the Sheet settings, tasks are kept in `data/local-ledger.json`.

## Put it online

Follow [docs/RUNBOOK.md](docs/RUNBOOK.md): Google Sheet, then Vercel. Vercel also starts the daily run.

## Safety

- The resumes in `data/` are fake samples. Outside `data/`, names become initials and contact details are removed.
- For candidates added on the Hiring page, only initials, company, source, location, years and skills are saved.
- Employees only write drafts. The Boss posts them and adds the links, and only then do they count as published.
- The email goes only to the Google account that owns the Sheet.
- To pause the daily run on the website: Vercel > Settings > Cron Jobs > Disable. A file named `PAUSED` stops the run that is started on a computer or on GitHub.
