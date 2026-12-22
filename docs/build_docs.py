"""Builds the proposal and the agency plan (.docx, plus .html used for the PDF). Run: python docs/build_docs.py"""
import html, os, sys
from docx import Document
from docx.shared import Pt, Cm, RGBColor
from docx.enum.section import WD_ORIENT
from PIL import Image, ImageDraw, ImageFont
HERE = os.path.dirname(os.path.abspath(__file__)); TMP = sys.argv[1] if len(sys.argv) > 1 else HERE

def diagram(path):
    W, H = 2200, 900; im = Image.new('RGB', (W, H), 'white'); d = ImageDraw.Draw(im)
    def font(n, bold=False):
        for f in (('arialbd.ttf' if bold else 'arial.ttf'), 'DejaVuSans.ttf'):
            try: return ImageFont.truetype(f, n)
            except OSError: pass
        return ImageFont.load_default(n)
    def box(x, y, w, h, title, sub, fill, ink='#18262a'):
        d.rounded_rectangle((x, y, x + w, y + h), 16, fill=fill, outline='#0d6b5a', width=3)
        lines = [(title, font(31, True))] + [(s, font(25)) for s in sub]
        top = y + (h - 40 * len(lines)) / 2
        for i, (t, f) in enumerate(lines): d.text((x + w / 2, top + 40 * i + 18), t, font=f, fill=ink, anchor='mm')
    def arrow(a, b, label=None, at=None, both=False):
        d.line((a, b), fill='#46556a', width=5)
        for p, q in ([(a, b), (b, a)] if both else [(a, b)]):
            dx, dy = q[0] - p[0], q[1] - p[1]; n = (dx * dx + dy * dy) ** .5; ux, uy = dx / n, dy / n
            d.polygon([q, (q[0] - 22 * ux - 12 * uy, q[1] - 22 * uy + 12 * ux), (q[0] - 22 * ux + 12 * uy, q[1] - 22 * uy - 12 * ux)], fill='#46556a')
        if label: d.text(at, label, font=font(24), fill='#46556a', anchor='mm')
    box(60, 60, 380, 150, 'Boss', ['uses the website'], '#e6eaf0')
    box(800, 40, 600, 190, 'Project Manager', ['assigns, checks, reports,', 'answers the chat'], '#0d6b5a', 'white')
    box(1760, 60, 380, 150, 'Daily email', ['to the Boss'], '#e6eaf0')
    arrow((440, 135), (800, 135), 'tasks and questions', (620, 105), True)
    arrow((1400, 135), (1760, 135), 'daily report', (1580, 105))
    team = [('Talent', 'Sourcer', 'where to look'), ('Resume', 'Parser', 'candidate records'), ('Pipeline', 'Manager', 'scores, stages'), ('Content', 'Writer', 'job ads, drafts'), ('Compliance', 'Auditor', 'data, bias check'), ('Onboarding', 'Coordinator', '30/60/90 plans'), ('HR', 'Analyst', 'numbers')]
    d.line((190, 320, 2010, 320), fill='#46556a', width=5); d.line((1100, 230, 1100, 320), fill='#46556a', width=5)
    for i, (a, b, c) in enumerate(team):
        x = 50 + i * 303; box(x, 380, 280, 180, a, [b, c], '#dcf2e6'); arrow((x + 140, 320), (x + 140, 380)); d.line((x + 140, 560, x + 140, 630), fill='#46556a', width=5)
    d.line((190, 630, 2010, 630), fill='#46556a', width=5); arrow((1100, 630), (1100, 700))
    d.text((1120, 662), 'status and output', font=font(24), fill='#46556a', anchor='lm')
    d.text((250, 290), 'Boss can also assign directly', font=font(24), fill='#46556a', anchor='mm')
    box(600, 700, 1000, 150, 'Google Sheet ledger', ['every task, output and chat; read by the website, reports, chat and email'], '#e6eaf0')
    im.save(path)

PROPOSAL = [
    ('h1', 'Agency Proposal: HR Agency'), ('p', 'Course assignment: Design, Deploy & Manage an Autonomous AI Agency. Lecturer: Amit Joshi. Submitted by: Abdul Qaleeq Mohammed.'),
    ('h2', 'Agency name and type'), ('p', 'HR Agency. Type: human resources and recruitment.'),
    ('h2', 'Problem and client'), ('p', 'Small companies and startups hire without an HR department. Reading resumes, writing job ads, tracking candidates and planning the first weeks of a new hire takes time that founders do not have, and good candidates get lost. Our client is a small company with a few open roles.'),
    ('h2', 'Main services'), ('ul', ['Candidate sourcing plans for each open role', 'Resume parsing, scoring and pipeline tracking', 'Job descriptions, social post drafts and outreach drafts', '30/60/90 day onboarding plans', 'Hiring numbers, data quality checks and biased wording checks']),
    ('h2', 'Why this fits 7+1 employees'), ('p', 'Hiring is a chain of separate jobs with clear hand-overs: find, read, score, write, check, onboard, measure. Seven specialists each own one job. A Project Manager assigns the work, logs every task in a Google Sheet, emails the Boss a daily report and answers questions.'),
    ('h2', 'Lecturer decision'), ('p', 'Approved / changes requested: ______________________'), ('p', 'Date: ______________    Signature: ______________________')]

PM = 'Project Manager'
ROLES = [['Employee', 'Responsibilities', 'Inputs', 'Outputs', 'Tools', 'KPIs', 'Reports to / hands over to'],
    [PM, 'Assigns and audits tasks, answers the chat', 'Boss requests, the ledger', 'Delegated tasks, daily report', 'Google Sheet, Gmail, dashboard', 'Tasks completed, blocked, overdue', 'Boss / all employees'],
    ['Talent Sourcer', 'Searches live jobs, plans where to find candidates', 'Open roles, Boss tasks', 'List of live jobs, sourcing plan', 'Free job sites, Sheet', 'Live jobs found, roles with a plan', PM + ' / Boss'],
    ['Resume Parser', 'Turns resumes into records', 'Resume files', 'Candidate records', 'Parser script, Sheet', 'Resumes read', PM + ' / Pipeline Manager'],
    ['Pipeline Manager', 'Scores and stages candidates', 'Candidate records, open roles', 'Ranked pipeline', 'Scoring script, Sheet', 'Candidates scored, shortlisted', PM + ' / HR Analyst, Content Writer'],
    ['Content Writer', 'Writes job ads, posts and messages to candidates', 'Open roles, Boss tasks', 'Drafts held for approval', 'Templates or AI model, Sheet', 'Job ads, post drafts, messages drafted', PM + ' / Compliance Auditor'],
    ['Compliance Auditor', 'Checks data quality and biased wording', 'Candidate records, job ads', 'List of things to fix', 'Check script, Sheet', 'Data and wording problems found', PM + ' / Boss'],
    ['Onboarding Coordinator', 'Plans the first 90 days', 'New hires list', '90-day plan with dates', 'Templates, Sheet', 'Onboarding plans made', PM + ' / hiring manager'],
    ['HR Analyst', 'Counts the hiring numbers', 'Scores, open roles, new hires', 'Hiring numbers and what to do', 'Metrics script, Sheet', 'Shortlisted, hiring problems found', PM + ' / Boss']]
PLAN = [
    ('h1', 'Agency Plan: HR Agency'), ('p', 'An HR and recruitment agency for small companies: one Project Manager and seven specialists. The Boss gives tasks to the Project Manager or to any employee.'),
    ('h2', 'Workflow'), ('img', 'workflow.png'),
    ('p', 'Every task moves from Queued to In Progress to Completed, or to Blocked with a reason the Boss can answer. The daily run is every weekday between 14:00 and 15:00 Riga time (15:00 to 16:00 in summer), and the Boss gets an email report every day. Nothing is published or sent to candidates without the Boss.'),
    ('h2', 'The team'), ('table', ROLES)]

def docx_out(name, blocks, wide):
    d = Document(); s = d.sections[0]
    s.page_width, s.page_height = (Cm(29.7), Cm(21)) if wide else (Cm(21), Cm(29.7))
    if wide: s.orientation = WD_ORIENT.LANDSCAPE
    s.left_margin = s.right_margin = Cm(1.6 if wide else 2.2); s.top_margin = s.bottom_margin = Cm(1.4 if wide else 2)
    st = d.styles['Normal']; st.font.name = 'Calibri'; st.font.size = Pt(10.5 if wide else 11); st.paragraph_format.space_after = Pt(6)
    for k, v in blocks:
        if k in ('h1', 'h2'):
            h = d.add_heading(v, 1 if k == 'h1' else 2); h.paragraph_format.page_break_before = v == 'The team'
            for r in h.runs: r.font.color.rgb = RGBColor(0x0d, 0x6b, 0x5a); r.font.name = 'Calibri'
        elif k == 'p': d.add_paragraph(v)
        elif k == 'ul':
            for x in v: d.add_paragraph(x, style='List Bullet').paragraph_format.space_after = Pt(1)
        elif k == 'img': d.add_picture(os.path.join(HERE, v), width=Cm(26))
        else:
            t = d.add_table(rows=0, cols=len(v[0])); t.style = 'Light Grid Accent 3'
            for i, row in enumerate(v):
                for c, text in zip(t.add_row().cells, row):
                    r = c.paragraphs[0].add_run(text); r.font.size = Pt(9); r.bold = i == 0 or text == row[0]; c.paragraphs[0].paragraph_format.space_after = Pt(1)
    d.save(os.path.join(HERE, name + '.docx'))
    e = html.escape
    body = ''.join({'h1': lambda v: f'<h1>{e(v)}</h1>', 'h2': lambda v: f'<h2{" style=break-before:page" if v == "The team" else ""}>{e(v)}</h2>', 'p': lambda v: f'<p>{e(v)}</p>', 'ul': lambda v: '<ul>' + ''.join(f'<li>{e(x)}</li>' for x in v) + '</ul>', 'img': lambda v: f'<img src="file:///{os.path.join(HERE, v).replace(os.sep, "/")}">',
        'table': lambda v: '<table>' + ''.join('<tr>' + ''.join(f'<{"th" if i == 0 else "td"}>{e(c)}</{"th" if i == 0 else "td"}>' for c in r) + '</tr>' for i, r in enumerate(v)) + '</table>'}[k](v) for k, v in blocks)
    css = f'@page{{size:A4 {"landscape" if wide else "portrait"};margin:{"14mm 16mm" if wide else "20mm 22mm"}}}body{{font:{"10.5" if wide else "11.5"}pt/1.45 Calibri,Arial;color:#18262a}}h1,h2{{color:#0d6b5a;margin:0 0 6px}}h2{{margin-top:14px;font-size:14pt}}img{{width:100%}}table{{border-collapse:collapse;font-size:9.5pt}}td,th{{border:1px solid #bcc8c3;padding:5px 7px;text-align:left;vertical-align:top}}th{{background:#dcf2e6}}tr{{break-inside:avoid}}'
    open(os.path.join(TMP, name + '.html'), 'w', encoding='utf-8').write(f'<!doctype html><meta charset="utf-8"><title>{e(blocks[0][1])}</title><style>{css}</style>{body}')

diagram(os.path.join(HERE, 'workflow.png'))
docx_out('HR_Agency_Proposal', PROPOSAL, False); docx_out('HR_Agency_Plan', PLAN, True)
