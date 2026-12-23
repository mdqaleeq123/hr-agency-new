// Builds HR_Agency_Presentation.pptx. Run: npm i --no-save pptxgenjs && node docs/build_deck.cjs
// The pictures in docs/screenshots show the real rows of the Google Sheet on 23 December 2026.
const path = require('path');
const pptxgen = require('pptxgenjs');
const pres = new pptxgen();
pres.layout = 'LAYOUT_WIDE'; // 13.33 x 7.5
pres.title = 'HR Agency: 8 digital employees'; pres.author = 'Abdul Qaleeq Mohammed';
const DEEP = '0A3F35', GREEN = '0D6B5A', INK = '16252A', MUTE = '506265', PALE = 'EAF3EF', LINE = 'CFDDD7', GOLD = 'FFC145', WHITE = 'FFFFFF';
const F = 'Calibri';
const img = (f) => path.join(__dirname, f);
let n = 1;
const text = (s, t, x, y, w, h, o = {}) => s.addText(t, { x, y, w, h, fontFace: F, fontSize: 18, color: INK, margin: 0, valign: 'top', ...o });
const card = (s, x, y, w, h, fill = WHITE) => s.addShape('roundRect', { x, y, w, h, rectRadius: 0.1, fill: { color: fill }, line: { color: fill === WHITE ? LINE : fill, width: 1 } });
function slide(title, notes) {
  const s = pres.addSlide(); n++; s.background = { color: 'F7FAF8' };
  text(s, title, 0.7, 0.45, 11.9, 0.75, { fontSize: 32, bold: true, color: DEEP, valign: 'middle' });
  text(s, 'HR Agency', 0.7, 7.02, 4, 0.28, { fontSize: 11, color: MUTE }); text(s, String(n), 11.63, 7.02, 1, 0.28, { fontSize: 11, color: MUTE, align: 'right' });
  if (notes) s.addNotes(notes); return s;
}
/** A picture of the website on the left, three short points on the right. */
function shot(title, file, points, notes, ratio = 1600 / 950) {
  const s = slide(title, notes); const w = 8.35; const h = w / ratio;
  s.addImage({ path: img('screenshots/' + file), x: 0.7, y: 1.5, w, h, altText: title }); s.addShape('rect', { x: 0.7, y: 1.5, w, h, fill: { color: WHITE, transparency: 100 }, line: { color: LINE, width: 1 } });
  points.forEach(([head, body], i) => { const y = 1.5 + i * 1.7; text(s, head, 9.45, y, 3.2, 0.4, { fontSize: 20, bold: true, color: GREEN }); text(s, body, 9.45, y + 0.42, 3.2, 1.15, { fontSize: 16 }); });
  return s;
}
const table = (s, rows, colW, y, fontSize, rowH) => s.addTable(rows.map((r, i) => r.map((c, j) => ({ text: c, options: { bold: i === 0 || j === 0, color: i === 0 ? WHITE : INK, fill: { color: i === 0 ? GREEN : i % 2 ? WHITE : PALE } } }))), { x: 0.7, y, w: 11.93, colW, rowH, fontFace: F, fontSize, border: { type: 'solid', pt: 0.75, color: LINE }, margin: [0.05, 0.12, 0.05, 0.12], valign: 'middle' });

// 1
const t = pres.addSlide(); t.background = { color: DEEP };
text(t, 'HR Agency', 0.8, 1.75, 7, 1.1, { fontSize: 66, bold: true, color: WHITE });
text(t, 'Eight digital employees. One command center.', 0.8, 2.95, 6.6, 1.1, { fontSize: 28, color: 'CFE9E0' });
text(t, 'Abdul Qaleeq Mohammed', 0.8, 5.25, 7, 0.45, { fontSize: 20, bold: true, color: GOLD });
text(t, 'Design, Deploy & Manage an Autonomous AI Agency\nLecturer: Amit Joshi', 0.8, 5.72, 7, 0.8, { fontSize: 16, color: 'CFE9E0' });
t.addImage({ path: img('screenshots/cover.png'), x: 7.9, y: 1.1, w: 4.65, h: 4.916, altText: 'A 3D cartoon of Abdul waves: Hello, Abdul Qaleeq', rounding: false });
t.addNotes('Hello, my name is Abdul Qaleeq. This is my project, HR Agency.');

// 2
let s = slide('Hiring is many small jobs, and a small company has no HR team', 'Small companies spend many hours on hiring. My agency does the routine work.');
[['Without the agency', ['Resumes wait in a folder', 'Nobody compares all candidates in the same way', 'New people start without a plan', 'Nobody counts the results'], WHITE, INK, MUTE], ['With the agency', ['Every resume becomes a record', 'Every candidate gets a score for the open roles', 'Every new hire gets a 90-day plan', 'A report comes every weekday by email'], GREEN, WHITE, GOLD]].forEach(([h, items, fill, ink, head], i) => {
  const x = 0.7 + i * 6.1; card(s, x, 1.6, 5.83, 4.7, fill); text(s, h, x + 0.4, 1.95, 5, 0.5, { fontSize: 24, bold: true, color: head });
  s.addText(items.map((c, k) => ({ text: c, options: { bullet: true, breakLine: k < items.length - 1 } })), { x: x + 0.4, y: 2.75, w: 5.05, h: 3.2, fontFace: F, fontSize: 21, color: ink, margin: 0, valign: 'top', paraSpaceAfter: 14 });
});

// 3
s = slide('The team: one Project Manager and seven specialists', 'There is one Project Manager and seven specialists. Each one has one clear job.');
const TEAM = [['PM', 'Project Manager', 'Gives out work, checks the team, answers the chat, writes the daily report', '0D6B5A'], ['TS', 'Talent Sourcer', 'Finds live jobs and plans where to find people', 'C2442D'], ['RP', 'Resume Parser', 'Turns resumes into candidate records', '8F6100'], ['CW', 'Content Writer', 'Writes job ads, posts and messages', '2360B8'], ['PI', 'Pipeline Manager', 'Scores candidates and gives each a stage', '6F48C0'], ['OC', 'Onboarding Coordinator', 'Plans the first 90 days of new people', 'B73770'], ['HA', 'HR Analyst', 'Counts the hiring numbers and says what to do', '3F7A1F'], ['CA', 'Compliance Auditor', 'Checks the data and the words in job ads', '0A6F8A']];
TEAM.forEach(([k, name, job, c], i) => {
  const x = 0.7 + (i % 4) * 3.03; const y = 1.55 + Math.floor(i / 4) * 2.62; card(s, x, y, 2.84, 2.42);
  s.addText(k, { shape: 'roundRect', rectRadius: 0.08, x: x + 0.22, y: y + 0.22, w: 0.62, h: 0.52, fill: { color: c }, color: WHITE, bold: true, fontFace: F, fontSize: 16, align: 'center', valign: 'middle', margin: 0 });
  text(s, name, x + 0.22, y + 0.88, 2.45, 0.35, { fontSize: 17, bold: true }); text(s, job, x + 0.22, y + 1.24, 2.45, 1.05, { fontSize: 14, color: MUTE });
});

// 4
s = slide('How work flows', 'I give a task on the website. The employee does the work. Every task is saved in the Google Sheet. The website, the reports, the chat and the email all read the same Sheet.');
const box = (x, y, w, h, a, b, fill = WHITE, ink = INK) => { card(s, x, y, w, h, fill); s.addText([{ text: a, options: { bold: true, fontSize: 18, breakLine: true } }, { text: b, options: { fontSize: 13 } }], { x: x + 0.08, y, w: w - 0.16, h, fontFace: F, color: ink, align: 'center', valign: 'middle', margin: 0 }); };
const line = (x, y, w, h, o = {}) => s.addShape('line', { x, y, w, h, line: { color: '6B7F80', width: 2, ...o } });
box(0.7, 1.55, 2.7, 1.1, 'Abdul', 'uses the website'); box(4.9, 1.45, 3.53, 1.3, 'Project Manager', 'assigns, checks, reports, answers the chat', GREEN, WHITE); box(9.93, 1.55, 2.7, 1.1, 'Daily email', 'to Abdul');
line(3.4, 2.1, 1.5, 0, { beginArrowType: 'triangle', endArrowType: 'triangle' }); text(s, 'tasks, questions', 3.4, 1.72, 1.5, 0.3, { fontSize: 12, color: MUTE, align: 'center' });
line(8.43, 2.1, 1.5, 0, { endArrowType: 'triangle' }); text(s, 'daily report', 8.43, 1.72, 1.5, 0.3, { fontSize: 12, color: MUTE, align: 'center' });
line(6.665, 2.75, 0, 0.45); line(1.49, 3.2, 10.35, 0);
TEAM.slice(1).forEach(([, name, , c], i) => { const x = 0.7 + i * 1.725; line(x + 0.79, 3.2, 0, 0.4, { endArrowType: 'triangle' }); s.addText(name.replace(' ', '\n'), { shape: 'roundRect', rectRadius: 0.08, x, y: 3.6, w: 1.58, h: 0.95, fill: { color: c }, color: WHITE, bold: true, fontFace: F, fontSize: 14, align: 'center', valign: 'middle', margin: 0 }); line(x + 0.79, 4.55, 0, 0.35); });
line(1.49, 4.9, 10.35, 0); line(6.665, 4.9, 0, 0.4, { endArrowType: 'triangle' }); text(s, 'status and finished work', 6.85, 4.95, 3, 0.3, { fontSize: 12, color: MUTE });
box(3.2, 5.3, 6.93, 1.1, 'Google Sheet', 'every task, all finished work and the chat. The website, reports, chat and email read it', PALE);
text(s, 'Abdul can also give a task directly to any employee.', 0.7, 6.52, 11.93, 0.3, { fontSize: 13, color: MUTE, align: 'center' });

// 5
s = slide('One real task, from start to finish in 7 seconds', 'This is a real task from the Google Sheet. It was finished seven seconds after I asked for it.');
[['Queued', '09:04:49', 'Abdul asks for 3 LinkedIn posts about the open roles', '5C6B73'], ['In Progress', '09:04:52', 'The Content Writer starts by itself. This is TASK-0055 of 23 December', '2360B8'], ['Completed', '09:04:56', '3 drafts are saved. Nothing is published before Abdul reads them', '0D6B5A']].forEach(([a, b, c, col], i) => {
  const x = 0.7 + i * 4.15; card(s, x, 1.6, 3.63, 3.0); s.addText(a, { shape: 'roundRect', rectRadius: 0.08, x: x + 0.3, y: 1.9, w: 1.7, h: 0.45, fill: { color: col }, color: WHITE, bold: true, fontFace: F, fontSize: 16, align: 'center', valign: 'middle', margin: 0 });
  text(s, b, x + 0.3, 2.5, 3, 0.55, { fontSize: 28, bold: true }); text(s, c, x + 0.3, 3.15, 3.05, 1.2, { fontSize: 17 }); if (i < 2) line(x + 3.63, 3.1, 0.52, 0, { endArrowType: 'triangle' });
});
card(s, 0.7, 4.95, 11.93, 1.45, 'FDF1EE'); text(s, 'Blocked', 1.0, 5.2, 2, 0.4, { fontSize: 20, bold: true, color: 'A3211A' });
text(s, 'If an employee can not do a task, it stops and writes the reason. Abdul adds a note and presses Try again.', 3.0, 5.2, 9.3, 1.0, { fontSize: 18 });

// 6
s = slide('What it is built with', 'The website runs on Vercel. The Google Sheet is the database. The email is sent by Google Apps Script.');
table(s, [['Part', 'Built with', 'What it does'], ['Employees', 'Node.js, one folder with a role for each', 'Do the work with built-in rules. Claude AI can be switched on with a key'], ['Database', 'Google Sheet and Apps Script', 'Keeps every task, the finished work and the chat'], ['Daily run', 'Vercel Cron', 'Starts the team on weekdays between 14:00 and 15:00, Riga time'], ['Daily email', 'Google Apps Script', 'Sends one report a day, only to the owner of the Sheet'], ['Website', 'HTML, CSS, JavaScript, Vercel Functions', 'Tasks, hiring, jobs, reports and chat'], ['3D office', 'three.js', 'Shows live who is working'], ['Login', 'Password and signed cookie', 'Only Abdul can enter. Eight wrong tries, then it waits']], [2.1, 4.3, 5.53], 1.5, 16, 0.6);

// 7
s = slide('The Google Sheet is the one source for everything', 'These are real rows from the Ledger tab. All numbers on the website come from here.');
table(s, [['Task ID', 'Employee', 'Task', 'Result', 'Time'], ['TASK-0053', 'Talent Sourcer', 'Find recruiter jobs in Latvia, Europe and remote', 'Found 33 live jobs', '4 sec'], ['TASK-0054', 'Resume Parser', 'Read all resumes', 'Read 4 resumes. 2 to check', '5 sec'], ['TASK-0055', 'Content Writer', 'Write 3 LinkedIn posts about our open roles', 'Wrote 3 drafts', '4 sec'], ['TASK-0056', 'Pipeline Manager', 'Score all candidates', 'Scored 4 candidates, 1 shortlisted', '5 sec'], ['TASK-0059', 'Compliance Auditor', 'Check all records and job ads', '3 things to check', '4 sec']], [1.5, 2.3, 4.2, 2.93, 1.0], 1.5, 15, 0.48);
[['Ledger', 'one row for each task'], ['Outputs', 'the finished work'], ['Chat', 'questions and answers'], ['Hiring', 'roles, candidates, new hires'], ['Daily email', 'reads the same rows']].forEach(([a, b], i) => { const x = 0.7 + i * 2.42; card(s, x, 4.95, 2.25, 1.35, i === 4 ? PALE : WHITE); text(s, a, x + 0.2, 5.15, 1.9, 0.4, { fontSize: 18, bold: true, color: GREEN }); text(s, b, x + 0.2, 5.55, 1.9, 0.65, { fontSize: 14, color: MUTE }); });

// 8
s = slide('Login and welcome', 'The website is protected. After the login, a 3D cartoon says hello and the dashboard opens.');
[['login.png', 'Only Abdul can sign in'], ['hello.png', 'A 3D cartoon says hello, then the dashboard opens']].forEach(([f, c], i) => { const x = 0.7 + i * 6.08; s.addImage({ path: img('screenshots/' + f), x, y: 1.6, w: 5.85, h: 3.473, altText: c }); s.addShape('rect', { x, y: 1.6, w: 5.85, h: 3.473, fill: { color: WHITE, transparency: 100 }, line: { color: LINE, width: 1 } }); text(s, c, x, 5.25, 5.85, 0.5, { fontSize: 18 }); });

// 9 to 15
shot('Overview: the whole agency on one page', 'team.png', [['Today in numbers', 'Completed, open, blocked, shortlisted and live jobs'], ['Needs you', 'The number in the menu shows what waits for Abdul'], ['Always live', 'The page reads the Google Sheet again by itself']], 'This is the overview. I see how many tasks are completed, open and blocked.');
shot('The live 3D office shows who is working', 'office.png', [['Not a video', 'Every person does what the Google Sheet says: working, blocked or free'], ['Click a person', 'See the task of this employee'], ['Give everyone a task', 'One button starts real work for the team']], 'This is the live office. It shows the real status of every employee.');
shot('Tasks move by themselves on the board', 'tasks.png', [['Four columns', 'Queued, In Progress, Blocked, Completed'], ['Search and filter', 'By employee, status, priority and date'], ['Open a task', 'Read the finished work, copy it or download it for Word']], 'This is the task board. A task moves from Queued to In Progress to Completed.');
shot('Hiring: from open role to first day', 'hiring.png', [['Add a role', 'The Content Writer writes the job ad'], ['Add a candidate', 'The Pipeline Manager gives a score'], ['Press Hire', 'The Onboarding Coordinator plans 90 days. This picture shows the sample roles']], 'I add a role, a candidate gets a score, and a new hire gets a 90-day plan.', 1570 / 875);
shot('The Talent Sourcer searches real job sites', 'jobs.png', [['Latvia, Europe, remote', '80 live jobs in this search'], ['Real links', 'Company, place, salary, date and source of each job'], ['Hire for this', 'One click makes an open role from a job']], 'These are real jobs from today.');
shot('Reports count the work of every employee', 'reports.png', [['Day, week, all time', 'Tasks, average time and results'], ['By employee', 'Who finished what'], ['Take it with you', 'CSV for Excel, PDF, or an email']], 'The reports show the work of the day.');
shot('The Project Manager answers from the Sheet', 'chat.png', [['Ask', '"What did each employee do today?"'], ['Order', '"Assign a task to the Content Writer"'], ['Same numbers', 'The chat and the reports use one shared calculation']], 'I can ask the Project Manager anything about the work.');

// 16
s = slide('Set up and hosting in four steps', 'The full steps are in the file docs/RUNBOOK.md on GitHub.');
[['Google Sheet', 'Paste Code.gs into Apps Script, run setup once, and deploy it as a web app'], ['Vercel', 'Connect the GitHub repository and add the login and the Sheet settings'], ['Deploy', 'Every change on GitHub goes online by itself'], ['Daily run', 'Vercel starts the team on weekdays. No computer has to be on']].forEach(([a, b], i) => { const x = 0.7 + i * 3.03; card(s, x, 1.6, 2.84, 3.3); text(s, String(i + 1), x + 0.28, 1.8, 1, 0.8, { fontSize: 44, bold: true, color: GREEN }); text(s, a, x + 0.28, 2.65, 2.35, 0.4, { fontSize: 20, bold: true }); text(s, b, x + 0.28, 3.1, 2.35, 1.6, { fontSize: 16, color: MUTE }); });
[['Website', 'https://hr-agency-gl29.vercel.app'], ['Code', 'https://github.com/mdqaleeq123/hr-agency-new']].forEach(([a, b], i) => { text(s, a, 0.7, 5.35 + i * 0.5, 1.3, 0.4, { fontSize: 18, bold: true, color: GREEN }); s.addText([{ text: b.replace('https://', ''), options: { hyperlink: { url: b }, color: INK } }], { x: 2.0, y: 5.35 + i * 0.5, w: 9, h: 0.4, fontFace: F, fontSize: 18, margin: 0, valign: 'top' }); });

// 17
s = slide('Problems on the way, and how they were solved', 'The hardest part was to make the website, the chat, the Sheet and the email show the same numbers.');
table(s, [['Problem', 'Solution'], ['The daily email showed 0 finished tasks, because nothing started the team', 'Vercel now starts the team every weekday'], ['The old website showed a saved file, not live data', 'The website now reads the Google Sheet through a server'], ['The chat and the reports could show different numbers', 'One shared file calculates all numbers'], ['An online server can stop after it answers', 'The work goes on in the background, and the Sheet saves each status'], ['Resumes have personal data', 'Only initials are saved. Emails and phone numbers are not']], [5.9, 6.03], 1.6, 18, 0.72);

// 18
s = slide('What works today, and what comes next', 'This was my HR Agency. Thank you for watching.');
[['61', 'tasks in the Google Sheet'], ['8', 'digital employees'], ['34', 'automatic tests, all pass']].forEach(([a, b], i) => { const x = 0.7 + i * 4.05; card(s, x, 1.55, 3.83, 1.55, i ? WHITE : GREEN); text(s, a, x + 0.3, 1.65, 1.35, 1.3, { fontSize: 50, bold: true, color: i ? GREEN : GOLD, valign: 'middle' }); text(s, b, x + 1.7, 1.65, 1.95, 1.3, { fontSize: 17, color: i ? INK : WHITE, valign: 'middle' }); });
[['Works', ['Tasks, hiring, job search, reports and chat', 'A daily run and a daily email', 'Drafts wait for Abdul before they go out']], ['Limits', ['Built-in rules, not an AI model, unless a key is added', 'Employees do not post or send messages themselves']], ['Next', ['Work with real candidates of a company', 'More job sites', 'Plan interviews in a calendar']]].forEach(([h, items], i) => { const x = 0.7 + i * 4.05; text(s, h, x, 3.5, 3.8, 0.45, { fontSize: 22, bold: true, color: GREEN }); s.addText(items.map((c, k) => ({ text: c, options: { bullet: true, breakLine: k < items.length - 1 } })), { x, y: 4.0, w: 3.75, h: 2.5, fontFace: F, fontSize: 17, color: INK, margin: 0, valign: 'top', paraSpaceAfter: 8 }); });
text(s, 'Numbers from 23 December 2026, 09:50.', 0.7, 6.55, 8, 0.3, { fontSize: 12, color: MUTE });
pres.writeFile({ fileName: process.argv[2] || img('HR_Agency_Presentation.pptx') }).then(() => console.log('done', n));
