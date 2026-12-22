# Setup and hosting guide

Do the steps in order. Never put a password or secret in the code, in chat or in a screenshot.

## 1. Google Sheet
1. Open the Sheet **HR Agency Ledger**, then Extensions > Apps Script.
2. Replace everything there with `apps-script/Code.gs` and save.
3. Choose **setup** at the top, press Run and approve. New tabs appear: Ledger, Outputs, Chat, Hiring. The old 4-column tab is kept as "Ledger (old 4 columns)" and its rows are copied over.
4. Deploy. First time: Deploy > New deployment > Web app > Execute as **Me** > Access **Anyone**. Updating: Deploy > Manage deployments > pencil > Version **New version** > Deploy. The URL stays the same.
5. Find `WEBHOOK_SECRET` in Project Settings > Script properties. Optional: add `DASHBOARD_URL` there so the email links to the site.
6. Share the Sheet as "Anyone with the link: Viewer". The secret is not in the Sheet.

## 2. Vercel (website)
1. In the Vercel project: Settings > Environment Variables. Add for Production:

| Name | Value |
|---|---|
| `BOSS_USERNAME` | the login name for the lecturer |
| `BOSS_PASSWORD` | a new password used only here |
| `SESSION_SECRET` | any random text of 16+ characters |
| `SHEET_WEBHOOK_URL` | the web app URL ending in `/exec` |
| `WEBHOOK_SECRET` | from step 1.5 |
| `SHEET_URL` | the Sheet's share link (optional) |
| `ANTHROPIC_API_KEY` | only for AI mode (optional, paid) |

2. Redeploy, open the site and sign in. Assign one task and check its row in the Sheet.

## 3. Daily run
Nothing to set up. Vercel starts it every weekday between 14:00 and 15:00 Riga time (15:00 to 16:00 in summer), with the settings from step 2. The Sheet gets a row for each of the 8 employees and the email arrives. On other days, or if the run did not happen, the Sheet sends the report by itself at about 18:30 Riga time.
To check or pause it: Vercel > Settings > Cron Jobs, and Logs for `/api/daily`.
Backup by hand: add `SHEET_WEBHOOK_URL` and `WEBHOOK_SECRET` as GitHub Actions secrets, then Actions > HR Agency daily run > Run workflow. It does nothing if the run of today is already in the Sheet.

## Job search

Open **Jobs**, type a job, choose the places and press **Run agent**. The Talent Sourcer searches four free public sources and lists the jobs with links. No key is needed. The daily run repeats the last search. **Hire for this** turns a job into an open role on the Hiring page.
Latvia shows public sector jobs only, with Latvian titles. Common English words such as nurse, teacher or accountant are translated for the search.

## If something fails
- "unauthorized": the two copies of `WEBHOOK_SECRET` differ.
- "run setup() in Apps Script first": do step 1.3.
- "unexpected answer": the web app is not deployed with access **Anyone**.
- The Sheet still behaves like before after a script change: you must deploy a **New version** (step 1.4).
- A task says "Not finished": open it and press **Start again**. For the Project Manager's daily row this finishes the run of today and sends the email.

## 4. Video (8 to 15 minutes)
1. Terminal: `npm run selftest`, then `npm run run -- --force`, and the files in `data/out/`.
2. The new Sheet rows and the email.
3. The site: sign in, assign a task to the Project Manager and one to an employee, watch the statuses change, open a finished task.
4. Hiring: add a role and a candidate, and watch the candidate get a score. Press Hire and open the 90-day plan.
5. Jobs: search a job in Latvia and open one of the links.
6. Reports: today and week, CSV and PDF. If you really posted a draft, open its task and add the link.
7. Chat: ask the example questions, including the one that creates a task.

## 5. Before submitting
- [ ] Sample data removed on the Hiring page, own roles and candidates added
- [ ] Proposal and proof that the lecturer approved it
- [ ] Agency plan
- [ ] Site URL with test login, Sheet link, GitHub link
- [ ] 3 daily emails from 3 different days, with real tasks in them
- [ ] Video and presentation with dashboard screenshots
- [ ] Keep the site online until grades are published
