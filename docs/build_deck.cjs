// Builds HR_Agency_Presentation.pptx. Run: npm i --no-save pptxgenjs && node docs/build_deck.cjs
const path = require('path');
const pptxgen = require('pptxgenjs');
const pres = new pptxgen();
pres.layout = 'LAYOUT_16x9';
pres.title = 'HR Agency: 8 autonomous AI employees';
const GREEN = '0D6B5A', INK = '18262A', MUTE = '566769', PALE = 'EAF3EF', LINE = 'D5DDD9';
const F = 'Calibri';
const img = (f) => path.join(__dirname, f);
let n = 0;
function slide(title) {
  const s = pres.addSlide(); n++;
  s.background = { color: 'FFFFFF' };
  s.addText(title, { x: 0.5, y: 0.3, w: 9, h: 0.6, fontFace: F, fontSize: 28, bold: true, color: GREEN, margin: 0 });
  s.addText(String(n + 1), { x: 9, y: 5.25, w: 0.5, h: 0.25, fontFace: F, fontSize: 10, color: MUTE, align: 'right', margin: 0 });
  return s;
}
const list = (s, items, o = {}) => s.addText(items.map((t, i) => ({ text: t, options: { bullet: true, breakLine: i < items.length - 1 } })), { x: 0.5, y: 1.15, w: 9, h: 3.8, fontFace: F, fontSize: 18, color: INK, valign: 'top', paraSpaceAfter: 10, margin: 0, ...o });
const table = (s, rows, colW, fontSize = 13) => s.addTable(rows.map((r, i) => r.map((c, j) => ({ text: c, options: { bold: i === 0 || j === 0, color: INK, fill: { color: i === 0 ? PALE : 'FFFFFF' } } }))), { x: 0.5, y: 1.1, w: 9, colW, fontFace: F, fontSize, border: { type: 'solid', pt: 0.75, color: LINE }, margin: 0.06, valign: 'middle' });
const shot = (title, file, caption) => { const s = slide(title); s.addImage({ path: img('screenshots/' + file), x: 1.72, y: 1.0, w: 6.56, h: 3.895, altText: title }); s.addText(caption, { x: 0.5, y: 4.95, w: 8.4, h: 0.4, fontFace: F, fontSize: 13, color: MUTE, align: 'center', margin: 0 }); };

const t = pres.addSlide(); t.background = { color: GREEN };
t.addText('HR Agency', { x: 0.6, y: 1.5, w: 8.8, h: 0.9, fontFace: F, fontSize: 50, bold: true, color: 'FFFFFF', margin: 0 });
t.addText('One Project Manager and seven AI employees, run from one Boss Command Center', { x: 0.6, y: 2.5, w: 8, h: 0.8, fontFace: F, fontSize: 21, color: 'DDF0EA', margin: 0 });
t.addText('Abdul Qaleeq Mohammed. Design, Deploy & Manage an Autonomous AI Agency. Lecturer: Amit Joshi', { x: 0.6, y: 4.6, w: 8.8, h: 0.4, fontFace: F, fontSize: 14, color: 'DDF0EA', margin: 0 });

list(slide('The problem we solve'), ['Small companies hire without an HR department', 'Resumes pile up, good candidates get lost, new hires have no plan', 'Hiring is a chain of separate jobs: find, read, score, write, check, onboard, measure', 'Seven specialists each own one job; a Project Manager runs the team']);
table(slide('The team'), [['Employee', 'Job', 'Main KPI'], ['Project Manager', 'Assigns, checks, reports, answers the chat', 'Tasks completed, blocked, overdue'], ['Talent Sourcer', 'Finds live jobs and plans where to find candidates', 'Jobs found, roles with a plan'], ['Resume Parser', 'Turns resumes into records', 'Resumes read'], ['Pipeline Manager', 'Scores candidates and gives each a stage', 'Candidates shortlisted'], ['Content Writer', 'Job ads, posts and messages to candidates', 'Drafts written'], ['Compliance Auditor', 'Checks the data and the wording of job ads', 'Problems found'], ['Onboarding Coordinator', 'Plans the first 90 days of new hires', 'Plans made'], ['HR Analyst', 'Hiring numbers, and what to do about them', 'Hiring problems found']], [2.4, 3.9, 2.7]);
let s = slide('How work flows'); s.addImage({ path: img('workflow.png'), x: 0.5, y: 1.1, w: 9, h: 3.682, altText: 'Boss to Project Manager to seven employees to Google Sheet' });
table(slide('Tech stack'), [['Part', 'Built with'], ['Employees', 'Node.js. Built-in rules and templates, with an optional Claude AI mode'], ['Ledger and database', 'Google Sheet, written through an Apps Script web app'], ['Daily email', 'Apps Script, sent every day, only to the owner'], ['Daily run', 'Vercel cron, weekdays between 14:00 and 15:00 Riga time (15:00 to 16:00 in summer)'], ['Website and chat', 'HTML, CSS and JavaScript with Vercel Functions'], ['Login', 'Signed cookie, 8 tries, password kept in Vercel settings']], [2.6, 6.4], 15);
shot('Dashboard: overview', 'team.png', 'What needs the Boss, every employee with status and output, and the latest activity');
shot('Dashboard: the live 3D office', 'office.png', 'Everyone does what the ledger says: working, blocked or free. The clock and the window follow Riga time');
shot('Dashboard: tasks', 'tasks.png', 'Statuses change by themselves here and in the Google Sheet');
shot('Dashboard: jobs', 'jobs.png', 'The Talent Sourcer finds live jobs in Latvia, Europe and remote; any of them can become an open role');
shot('Dashboard: hiring', 'hiring.png', 'The Boss adds roles, candidates and new hires; the employees write the job ad, the score and the 90-day plan');
shot('Dashboard: reports', 'reports.png', 'Daily and weekly, per employee, with CSV and PDF export');
shot('Dashboard: chat', 'chat.png', 'Answers are calculated from the same ledger as the dashboard');
list(slide('Setup and hosting'), ['Google Sheet: paste Code.gs, run setup, deploy as a web app', 'Vercel: connect the GitHub repository, add the login and Sheet settings, deploy', 'Daily run: Vercel starts it on weekdays, nothing more to set up', 'Full steps are in docs/RUNBOOK.md', 'Code: github.com/mdqaleeq123/hr-agency-new']);
table(slide('Challenges'), [['Problem', 'What we did'], ['Daily emails showed 0 runs because nothing started the employees', 'The website now starts the team itself every weekday'], ['The old site showed a saved file, not live data', 'The site now reads the Sheet through a server'], ['Chat could disagree with the dashboard', 'One shared file calculates the numbers for the dashboard, the reports and the chat'], ['A hosted server can stop after it replies', 'The employee keeps working in the background; the Sheet stores each status'], ['Personal data in resumes', 'Names become initials. Emails and phone numbers never leave the data folder']], [4.2, 4.8], 14);
list(slide('Outcomes and next steps'), ['Working: tasks, live board, live job search, hiring, reports, chat, daily email, one shared ledger', 'Safe by design: posts and messages are drafts until the Boss acts', 'Limit: rule-based work unless AI mode is switched on', 'Next: more job sites, post to LinkedIn automatically, schedule interviews']);
pres.writeFile({ fileName: img('HR_Agency_Presentation.pptx') }).then(() => console.log('done'));
