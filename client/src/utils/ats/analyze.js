// The checker itself. It reads the resume and the job description, compares them the way an applicant tracking system and a recruiter
// would, and returns a score with every reason behind it, so nothing in the result is a black box.
//
//   Overall = 65% how well the resume fits THIS job + 35% how well the resume works as a resume
//   Fit     = 60% skills and keywords + 20% job title and level + 20% years of experience and education
//   Health  = 40% will a parser read it + 35% how well the bullets are written + 25% is everything there
//
// Without a job description only the "health" half is scored.
import { ACTION_VERBS, CATEGORY_LABEL, FILLER_PHRASES, IMPLIES, RELATED_GROUPS, SENIORITY, SKILLS, WEAK_OPENINGS } from './lexicon.js'
import { clamp, findAll, round, snippetAround, stem, stemEq, tokenize, wordCount, phraseAt } from './text.js'
import { parseJob } from './parseJob.js'
import { parseResume } from './parseResume.js'

export const WEIGHTS = { match: 0.65, health: 0.35, keywords: 0.6, title: 0.2, experience: 0.2, format: 0.4, content: 0.35, completeness: 0.25 }
const CREDIT = { demonstrated: 1, summary: 0.9, listed: 0.75, implied: 0.7, related: 0.35, missing: 0 }
const ACTION_STEMS = new Set([...ACTION_VERBS].map((v) => stem(v)))

export const gradeFor = (score) => (score >= 85 ? { id: 'excellent', label: 'Excellent', note: 'Strong on this job and easy for a system to read.' }
    : score >= 70 ? { id: 'strong', label: 'Strong', note: 'A good match with a few things worth fixing.' }
        : score >= 55 ? { id: 'fair', label: 'Fair', note: 'Close, but important keywords or details are missing.' }
            : score >= 40 ? { id: 'weak', label: 'Needs work', note: 'It would likely be filtered out. The fixes below help the most.' }
                : { id: 'poor', label: 'Poor match', note: 'Large gaps for this role. Start with the priority fixes.' })

// ---------------------------------------------------------------- bullets

const NUMBERISH = /(?<![A-Za-z])\d[\d,.]*\s?(%|k\b|m\b|x\b|\+|lakhs?|crores?|million|billion|hrs?|hours?|days?|weeks?|months?|minutes?|mins?|seconds?|ms\b|users?|customers?|clients?|orders?|requests?|people|members|engineers|projects?|teams?|units?|parts?|tons?|kg|mm)?/i
const hasMetric = (text) => {
    const t = text.replace(/\b(19|20)\d{2}\b/g, ' ').replace(/\b[A-Za-z]+\d+[A-Za-z]*\b|\b\d+[A-Za-z]\b/g, ' ')   // years, S3, EC2, 5S, 8D, ES6 are names, not results
    return /[%₹$£€]/.test(t) || (/\b\d[\d,.]*\b/.test(t) && NUMBERISH.test(t))
}
const firstWord = (text) => (text.match(/^[A-Za-z][A-Za-z'-]*/) || [''])[0]
const startsWithVerb = (text) => {
    const w = firstWord(text).toLowerCase()
    if (!w) return false
    if (ACTION_STEMS.has(stem(w))) return true
    return /ed$/.test(w) && w.length > 4 && !/^(need|speed|embed|proceed|succeed|exceed|feed|seed|bleed|breed)ed?$/.test(w)
}

export function analyseBullets(bullets) {
    const rows = bullets.map((b) => {
        const text = b.text.replace(/\s+/g, ' ').trim()
        const words = wordCount(text)
        const weak = WEAK_OPENINGS.find((w) => w.re.test(text)) || null
        const verb = !weak && startsWithVerb(text)
        const metric = hasMetric(text)
        const issues = []
        let rewrite = null
        if (weak) { issues.push(weak.why); rewrite = `${weak.fix} ${text.replace(weak.re, '').replace(/^./, (c) => c.toLowerCase())}` }
        else if (!verb) issues.push('Starts without an action verb. Open with what you did: Built, Led, Reduced, Launched.')
        if (!metric) issues.push('No number. Add how many, how much, how fast or how often.')
        if (words > 34) issues.push('Very long. Aim for 1 to 2 lines (under 30 words).')
        if (words < 6) issues.push('Very short. Say what you did and what came of it.')
        const severity = (weak ? 3 : 0) + (!weak && !verb ? 2 : 0) + (metric ? 0 : 2) + (words > 34 ? 1 : 0) + (words < 6 ? 1 : 0)
        return { text, words, weak: !!weak, verb: !!verb, metric, issues, rewrite, severity, section: b.section }
    })
    const n = rows.length
    const verbRatio = n ? rows.filter((r) => r.verb).length / n : 0
    const metricRatio = n ? rows.filter((r) => r.metric).length / n : 0
    const weakRatio = n ? rows.filter((r) => r.weak).length / n : 0
    const goodLength = n ? rows.filter((r) => r.words >= 8 && r.words <= 30).length / n : 0
    const openers = {}
    for (const r of rows) { const w = firstWord(r.text).toLowerCase(); if (w) openers[w] = (openers[w] || 0) + 1 }
    const repeated = Object.entries(openers).filter(([, c]) => c >= 3).sort((a, b) => b[1] - a[1]).map(([w, c]) => ({ word: w, count: c }))
    return { rows, n, verbRatio, metricRatio, weakRatio, goodLength, repeated, avgWords: n ? round(rows.reduce((s, r) => s + r.words, 0) / n, 1) : 0 }
}

const contentScore = (b, fillerCount, pronouns, { metricRatio = b.metricRatio } = {}) => {
    if (!b.n) return 40
    const v = Math.min(1, b.verbRatio / 0.8); const m = Math.min(1, metricRatio / 0.5); const l = Math.min(1, b.goodLength / 0.8)
    const raw = 100 * (0.3 * v + 0.35 * m + 0.15 * l + 0.2 * (1 - Math.min(1, b.weakRatio / 0.4)))
    return clamp(raw - Math.min(12, fillerCount * 3) - Math.min(8, pronouns * 1.5))
}

// ---------------------------------------------------------------- format and completeness checks

const val = (s) => (s === 'pass' ? 1 : s === 'warn' ? 0.5 : 0)

function formatChecks(resume, meta) {
    const text = resume.text
    const words = wordCount(text)
    const checks = []
    const add = (id, label, status, weight, detail, fix) => checks.push({ id, label, status, weight, detail, fix: status === 'pass' ? '' : fix })

    add('readable', 'Text can be read from the file', text.length >= 300 ? 'pass' : text.length >= 120 ? 'warn' : 'fail', 25,
        text.length >= 300 ? `${words} words were read from your file.` : text.length >= 120 ? 'Very little text could be read.' : 'Almost no text could be read. It looks like a scanned page or an image.',
        'Export the resume as a text-based PDF or a Word file from your editor. A photo, a scan or a "print to image" file cannot be read by a system.')
    const ft = String(meta.fileType || 'text').toLowerCase()
    add('type', 'File type is one systems accept', ['pdf', 'docx', 'text', 'txt'].includes(ft) ? 'pass' : 'warn', 4,
        `Your file is a ${ft.toUpperCase()}.`, 'Save the resume as a PDF or DOCX. Older .doc, pages and image files are read less reliably.')
    add('columns', 'Single-column reading order', meta.columns ? 'warn' : 'pass', 12,
        meta.columns ? 'Your pages are laid out in more than one column. Some systems read across the columns and mix the lines up.' : 'The text flows in one column.',
        'Use one column for your experience. A narrow side bar is risky: put skills and contact details at the top or bottom instead.')
    const hazard = meta.tables || meta.textBoxes || meta.images
    add('objects', 'No tables, text boxes or images holding text', hazard ? 'warn' : 'pass', 10,
        hazard ? `Found ${[meta.tables && 'tables', meta.textBoxes && 'text boxes', meta.images && 'images'].filter(Boolean).join(', ')}. Text inside them is often skipped or read out of order.` : 'No tables, text boxes or pictures found.',
        'Move the text out of tables and text boxes into plain paragraphs and bullets. Skip photos and logos.')
    add('header', 'Contact details are in the page body', meta.headerContact ? 'warn' : 'pass', 6,
        meta.headerContact ? 'Your email or phone is only in the page header or footer, which many systems ignore.' : 'Contact details are in the body of the page.',
        'Put your email and phone at the top of the first page, not in the header area.')

    const need = ['experience', 'education', 'skills']
    const has = (id) => resume.has(id) || (id === 'experience' && (resume.has('projects') || resume.entries.length > 0))
    const missing = need.filter((id) => !has(id))
    add('headings', 'Standard section headings', missing.length === 0 ? 'pass' : missing.length === 1 ? 'warn' : 'fail', 14,
        missing.length === 0 ? 'Experience, Education and Skills were all found by their headings.' : `No clear ${missing.map((m) => m[0].toUpperCase() + m.slice(1)).join(' or ')} section was found.`,
        'Use the plain headings a parser knows: "Work Experience", "Education", "Skills", "Projects". Creative names like "My Journey" are not read as sections.')

    const undated = resume.entries.length === 0 && resume.has('experience')
    const mixed = resume.dateStyles.length > 1
    add('dates', 'Dates are clear and consistent', undated ? 'warn' : mixed ? 'warn' : 'pass', 10,
        undated ? 'Your jobs have no readable start and end dates, so your years of experience cannot be worked out.' : mixed ? `You use more than one date style (${resume.dateStyles.join(', ')}).` : resume.entries.length ? `${resume.entries.length} dated entries were read.` : 'No dated experience entries (fine for a fresher).',
        'Write every date range the same way, for example "Jan 2022 - Mar 2024", and use "Present" for a current job.')

    const pages = Number(meta.pages) || 0
    const longForLevel = pages > 2 && resume.experience.years < 10
    add('length', 'Sensible length', words >= 250 && words <= 900 && !longForLevel ? 'pass' : words >= 150 && words <= 1200 ? 'warn' : 'fail', 8,
        `${words} words${pages ? ` on ${pages} page${pages > 1 ? 's' : ''}` : ''}.`,
        words < 250 ? 'Add detail: aim for 350 to 700 words, one page if you are early in your career and two at most otherwise.' : 'Trim older or less relevant detail. One page up to about 5 years of experience, two pages at most after that.')

    const odd = (text.match(/[-☀-➿\uD83C-\uDBFF�]/g) || []).length
    add('glyphs', 'No icons or unusual symbols', odd > 4 ? 'warn' : 'pass', 6,
        odd > 4 ? `Found ${odd} icon or symbol characters that may turn into boxes or gibberish.` : 'No problem characters found.',
        'Replace icon fonts and decorative symbols with plain text and standard bullets.')

    add('personal', 'No unneeded personal details', resume.personalDetails.length ? 'warn' : 'pass', 4,
        resume.personalDetails.length ? `Found: ${resume.personalDetails.join(', ')}.` : 'No date of birth, marital status or similar details.',
        'Remove personal details such as date of birth, marital status and parents\' names. They use space, are not asked for in most applications, and can invite bias.')

    const longParas = resume.lines.filter((l) => wordCount(l.text) > 55 && !/^[•\-*]/.test(l.text)).length
    add('paragraphs', 'Short, scannable lines', longParas > 2 ? 'warn' : 'pass', 5,
        longParas > 2 ? `${longParas} long paragraphs found. Recruiters skim; they will not read a wall of text.` : 'No long walls of text.',
        'Break long paragraphs into bullets of one or two lines each.')
    return checks
}

function completenessChecks(resume) {
    const c = resume.contact
    const items = []
    const add = (id, label, ok, points, detail, fix) => items.push({ id, label, ok, points, detail, fix: ok ? '' : fix })
    add('name', 'Name at the top', !!c.name, 10, c.name ? `Read as "${c.name}".` : 'Your name was not clearly found at the top.', 'Put your full name on the first line, in plain text.')
    add('email', 'Email address', !!c.email, 20, c.email ? c.email : 'No email address was found.', 'Add a professional email address.')
    add('phone', 'Phone number', !!c.phone, 15, c.phone ? c.phone : 'No phone number was found.', 'Add a phone number with the country code.')
    add('links', 'LinkedIn, GitHub or portfolio', !!(c.linkedin || c.github || c.website), 10, c.linkedin || c.github || c.website || 'No profile link found.', 'Add your LinkedIn (and GitHub or portfolio if relevant).')
    add('skills', 'A skills section', resume.has('skills') || resume.listedSkills.length > 3, 15, resume.has('skills') ? `${resume.listedSkills.length} skills listed.` : 'No skills section found.', 'Add a Skills section listing your tools and technologies in plain text, separated by commas.')
    add('education', 'Education', resume.has('education') || resume.education.length > 0, 15, resume.bestDegree ? `${resume.bestDegree.label} found.` : 'No education section found.', 'Add your degree, college and year of passing.')
    add('experience', 'Experience, internships or projects', resume.entries.length > 0 || resume.has('projects') || resume.has('experience'), 15, resume.entries.length ? `${resume.entries.length} experience entries.` : resume.has('projects') ? 'Projects found.' : 'No work, internship or project section found.', 'Add your experience, internships or projects with dates and bullet points.')
    return items
}

// ---------------------------------------------------------------- matching

const sectionCredit = (resume, start) => {
    const id = resume.sectionAt(start)
    if (['experience', 'projects', 'achievements'].includes(id)) return { level: 'demonstrated', where: id }
    if (id === 'summary') return { level: 'summary', where: id }
    return { level: 'listed', where: id }
}

const WHERE_LABEL = { experience: 'Experience', projects: 'Projects', achievements: 'Achievements', summary: 'Summary', skills: 'Skills section', education: 'Education', header: 'Top of resume', certifications: 'Certifications', declaration: 'Details', publications: 'Publications', languages: 'Languages', interests: 'Interests', references: 'References' }

function indexResumeSkills(resume) {
    const hits = new Map()
    for (const s of SKILLS) {
        const found = findAll(resume.text, [s.name, ...s.aliases])
        if (found.length) hits.set(s.name, found)
    }
    // a skill inside a longer skill ("React" in "React Native") only counts when it also stands alone
    const spans = []
    for (const [name, list] of hits) for (const h of list) spans.push({ ...h, skill: name })
    for (const [name, list] of hits) {
        const alone = list.filter((h) => !spans.some((o) => o.skill !== name && o.start <= h.start && o.end >= h.end && (o.end - o.start) > (h.end - h.start)))
        if (alone.length) hits.set(name, alone); else hits.delete(name)
    }
    return hits
}

function matchTerm(term, resume, resumeHits, resumeTokens) {
    if (term.kind === 'skill') {
        const own = resumeHits.get(term.name)
        if (own?.length) {
            const credits = own.map((h) => sectionCredit(resume, h.start))
            const best = credits.find((c) => c.level === 'demonstrated') || credits.find((c) => c.level === 'summary') || credits[0]
            const first = own[0]
            return { level: best.level, credit: CREDIT[best.level], where: [...new Set(credits.map((c) => WHERE_LABEL[c.where] || 'Resume'))], count: own.length, snippet: snippetAround(resume.text, first.start, first.end), via: null }
        }
        for (const [other, list] of resumeHits) {
            if (IMPLIES[other]?.includes(term.name)) return { level: 'implied', credit: CREDIT.implied, where: [WHERE_LABEL[sectionCredit(resume, list[0].start).where] || 'Resume'], count: list.length, snippet: snippetAround(resume.text, list[0].start, list[0].end), via: other }
        }
        const group = RELATED_GROUPS.find((g) => g.includes(term.name))
        if (group) {
            for (const member of group) {
                if (member === term.name) continue
                const list = resumeHits.get(member)
                if (list?.length) return { level: 'related', credit: CREDIT.related, where: [WHERE_LABEL[sectionCredit(resume, list[0].start).where] || 'Resume'], count: list.length, snippet: snippetAround(resume.text, list[0].start, list[0].end), via: member }
            }
        }
        return { level: 'missing', credit: 0, where: [], count: 0, snippet: '', via: null }
    }
    const at = phraseAt(resumeTokens, term.stems, 3)
    if (at >= 0) {
        const start = resumeTokens[at].start
        const end = resumeTokens[Math.min(resumeTokens.length - 1, at + term.stems.length - 1)].start + 8
        const c = sectionCredit(resume, start)
        return { level: c.level, credit: CREDIT[c.level], where: [WHERE_LABEL[c.where] || 'Resume'], count: 1, snippet: snippetAround(resume.text, start, end), via: null }
    }
    return { level: 'missing', credit: 0, where: [], count: 0, snippet: '', via: null }
}

const SYNONYMS = [['developer', 'engineer', 'programmer', 'sde', 'swe', 'coder'], ['analyst', 'associate'], ['executive', 'officer', 'specialist'], ['manager', 'lead', 'head'], ['intern', 'trainee', 'apprentice'], ['consultant', 'advisor', 'adviser']]
const titleStems = (title) => tokenize(title).filter((t) => !SENIORITY.some((x) => x.re.test(t.raw))).map((t) => t.stem).filter(Boolean)
const sameWord = (a, b) => stemEq(a, b) || SYNONYMS.some((g) => g.some((w) => stemEq(stem(w), a)) && g.some((w) => stemEq(stem(w), b)))
const GENERIC_TITLE = new Set(['senior', 'junior', 'sr', 'jr', 'lead', 'principal', 'staff', 'associate', 'graduate', 'trainee', 'intern', 'engineer', 'developer', 'manager', 'executive', 'officer', 'specialist', 'analyst', 'assistant'].map((w) => stem(w)))

// A job title's distinctive word ("backend", "mechanical") is satisfied when the resume's skills clearly show that field, even if no title says it.
const DOMAINS = {
    backend: ['Node.js', 'Django', 'Flask', 'FastAPI', 'Spring Boot', 'Express', 'NestJS', 'Laravel', 'Ruby on Rails', 'ASP.NET', 'Microservices', 'REST API', 'PostgreSQL', 'MySQL', 'MongoDB', 'Redis', 'API Design', 'Java', 'Go'],
    frontend: ['React', 'Angular', 'Vue', 'Svelte', 'Next.js', 'HTML', 'CSS', 'JavaScript', 'TypeScript', 'Redux', 'Tailwind CSS', 'Bootstrap'],
    mobile: ['Android', 'iOS', 'React Native', 'Flutter', 'Swift', 'Kotlin', 'Mobile Development'],
    data: ['SQL', 'Pandas', 'Tableau', 'Power BI', 'Excel', 'Data Analysis', 'Statistics', 'ETL', 'Apache Spark', 'Data Visualization'],
    devop: ['Docker', 'Kubernetes', 'Terraform', 'Ansible', 'Jenkins', 'AWS', 'Azure', 'GCP', 'CI/CD', 'Linux'],
    cloud: ['AWS', 'Azure', 'GCP', 'Docker', 'Kubernetes', 'Terraform', 'Cloud Computing'],
    learning: ['Machine Learning', 'Deep Learning', 'TensorFlow', 'PyTorch', 'NLP', 'Scikit-learn', 'Computer Vision'],
    test: ['Selenium', 'Cypress', 'Playwright', 'Test Automation', 'JUnit', 'Postman', 'Manual Testing', 'Unit Testing'],
    qa: ['Selenium', 'Cypress', 'Playwright', 'Test Automation', 'JUnit', 'Postman', 'Manual Testing', 'Unit Testing'],
    secur: ['Cybersecurity', 'OWASP', 'SIEM', 'Penetration Testing', 'Network Security', 'Encryption'],
    design: ['Figma', 'Adobe XD', 'Wireframing', 'Prototyping', 'User Research', 'UI/UX', 'Photoshop'],
    market: ['SEO', 'Google Ads', 'Content Marketing', 'Email Marketing', 'Social Media Marketing', 'Digital Marketing', 'HubSpot'],
    sale: ['B2B Sales', 'CRM', 'Salesforce', 'Lead Generation', 'Account Management', 'Business Development', 'Sales Strategy'],
    financ: ['Accounting', 'Financial Analysis', 'Tally', 'Budgeting', 'GST', 'Auditing', 'SAP FICO', 'Financial Reporting', 'Financial Modeling'],
    account: ['Accounting', 'Tally', 'GST', 'Auditing', 'Bookkeeping', 'Accounts Payable', 'Accounts Receivable', 'Taxation'],
    recruit: ['Recruitment', 'Sourcing', 'Onboarding', 'HRIS', 'Interviewing', 'Applicant Tracking System'],
    mechanic: ['AutoCAD', 'SolidWorks', 'CAD', 'Injection Moulding', 'Lean Manufacturing', 'Six Sigma', 'Kaizen', '5S', 'CNC', 'GD&T', 'Quality Control', 'Plastic Processing', 'Machine Design', 'Thermodynamics'],
    product: ['Lean Manufacturing', 'Six Sigma', 'Kaizen', '5S', 'Production Planning', 'Quality Control', 'Injection Moulding', 'CNC', 'Plastic Processing', 'Preventive Maintenance'],
    manufactur: ['Lean Manufacturing', 'Six Sigma', 'Kaizen', '5S', 'Production Planning', 'Quality Control', 'Injection Moulding', 'CNC', 'OEE', 'TPM'],
    electric: ['PLC', 'SCADA', 'Embedded Systems', 'Arduino', 'Microcontrollers', 'PCB Design', 'Circuit Design', 'Control Systems', 'Power Systems'],
    embedd: ['Embedded Systems', 'Embedded C', 'Arduino', 'Microcontrollers', 'RTOS', 'C', 'C++'],
    suppl: ['Supply Chain', 'Logistics', 'Procurement', 'Inventory Management', 'Vendor Management', 'ERP', 'SAP', 'Demand Planning'],
    logist: ['Supply Chain', 'Logistics', 'Procurement', 'Inventory Management', 'Warehouse Management', 'Fleet Management'],
    operat: ['Operations Management', 'Process Improvement', 'Supply Chain', 'Project Management', 'Six Sigma', 'ERP'],
}
const domainShown = (word, resumeHits) => {
    const list = Object.entries(DOMAINS).find(([k]) => word.startsWith(k))?.[1]
    if (!list) return false
    return list.filter((n) => resumeHits.has(n)).length >= 2
}

function titleFit(job, resume, resumeHits) {
    if (!job.title) return null
    const want = titleStems(job.title)
    if (!want.length) return null
    const headline = resume.lines.slice(0, 10).map((l) => l.text).filter((t) => t.length < 90 && !/@|\d{5}/.test(t)).join(' | ')
    const summary = resume.has('summary') ? resume.lines.slice(0, 18).map((l) => l.text).join(' ') : ''
    const weightOf = (w) => (GENERIC_TITLE.has(w) ? 0.5 : 1.5)
    const scoreOf = (t) => {
        const have = titleStems(t)
        if (!have.length) return 0
        const hit = want.filter((w) => have.some((h) => sameWord(w, h)))
        return hit.reduce((s, w) => s + weightOf(w), 0) / want.reduce((s, w) => s + weightOf(w), 0)
    }
    // the skills may prove the field even when no title says so; the generic words (engineer, trainee) are then judged on the titles and degree
    const fieldOk = (w) => !GENERIC_TITLE.has(w) && domainShown(w, resumeHits)
    const candidates = []
    resume.titles.slice(0, 3).forEach((t, i) => candidates.push({ text: t, f: [1, 0.85, 0.7][i] }))
    if (headline) candidates.push({ text: headline, f: 0.8 })
    if (summary) candidates.push({ text: summary, f: 0.7 })
    if ((job.fresher || (job.seniority && job.seniority.level <= 1)) && resume.bestDegree) candidates.push({ text: resume.bestDegree.line, f: 0.85 })
    let best = 0; let bestTitle = ''
    for (const c of candidates) {
        const have = titleStems(c.text)
        const hit = want.filter((w) => have.some((h) => sameWord(w, h)) || fieldOk(w))
        const s = (hit.reduce((acc, w) => acc + weightOf(w), 0) / want.reduce((acc, w) => acc + weightOf(w), 0)) * c.f
        if (s > best) { best = s; bestTitle = resume.titles.includes(c.text) ? c.text : '' }
    }
    const yearsLevel = resume.experience.years < 1 ? 0 : resume.experience.years < 3 ? 1 : resume.experience.years < 5 ? 2 : resume.experience.years < 9 ? 3 : 4
    const resumeLevel = Math.max(resume.seniorityInTitles.length ? Math.max(...resume.seniorityInTitles) : 0, yearsLevel)
    const wantLevel = job.seniority?.level ?? null
    let levelFactor = 1; let levelNote = ''
    if (wantLevel !== null) {
        const gap = wantLevel - resumeLevel
        if (gap >= 2) { levelFactor = 0.6; levelNote = `The role is ${job.seniority.id}-level; your titles and years read as more junior.` }
        else if (gap === 1) { levelFactor = 0.88; levelNote = `The role is ${job.seniority.id}-level; you are one step below on paper.` }
        else if (gap <= -3) levelNote = 'You may look overqualified for this level.'
    }
    return { score: clamp(best * levelFactor * 100), text: best, bestTitle, levelNote, wantTitle: job.title, resumeLevel, wantLevel }
}

function experienceFit(job, resume) {
    const req = job.requiredYears
    const have = resume.experience.years
    let years = 1; let yearsNote = ''
    if (req && req > 0) {
        years = have >= req ? 1 : have >= req * 0.85 ? 0.95 : clamp((have / req) * 100, 0, 100) / 100
        yearsNote = have >= req ? `You have about ${round(have, 1)} years; the job asks for ${req}+.` : `You show about ${round(have, 1)} years; the job asks for ${req}+.`
        if (have >= Math.max(req * 2.5, req + 6)) yearsNote += ' You may look overqualified.'
    } else if (req === 0 || job.fresher) yearsNote = 'The job is open to freshers or early-career applicants.'
    else yearsNote = 'The job does not name a number of years.'
    let edu = 1; let eduNote = ''
    if (job.education) {
        const best = resume.bestDegree?.level ?? 0
        if (best >= job.education.level) { edu = 1; eduNote = `${resume.bestDegree.label} meets the ${job.education.label.toLowerCase()} asked for.` }
        else if (job.education.preferred) { edu = 0.85; eduNote = `A ${job.education.label.toLowerCase()} is preferred.` }
        else if (best > 0) { edu = 0.5; eduNote = `The job asks for a ${job.education.label.toLowerCase()}; your highest found is ${resume.bestDegree.label.toLowerCase()}.` }
        else { edu = 0.4; eduNote = `The job asks for a ${job.education.label.toLowerCase()}, and no degree was found in your resume.` }
    }
    return { score: clamp((0.75 * years + 0.25 * edu) * 100), years: round(have, 1), requiredYears: req, yearsFit: years, yearsNote, eduFit: edu, eduNote }
}

// ---------------------------------------------------------------- how to say it

const HOW_TO_ADD = {
    soft: (n) => `Show "${n}" through a result instead of listing it: "Led a team of 5 to ship X two weeks early".`,
    cert: (n) => `If you hold ${n}, add it under Certifications with the year. If not, do not claim it.`,
    method: (n) => `Mention ${n} in a bullet that shows you used it, for example the team size, tool or outcome.`,
    keyword: (n) => `The job repeats "${n}". If it describes your work, use the same words in a bullet.`,
}
const howToAdd = (term) => (HOW_TO_ADD[term.cat] || ((n) => `Add ${n} to your Skills section if you have used it, and show it in a bullet under the most relevant job or project.`))(term.name)

// ---------------------------------------------------------------- the analysis

export function analyze({ resumeText, jobText = '', meta = {}, now = new Date() }) {
    const resume = parseResume(resumeText, { now })
    const job = jobText && jobText.trim().length >= 10 ? parseJob(jobText) : null
    const checks = formatChecks(resume, meta)
    const completeness = completenessChecks(resume)
    const bullets = analyseBullets(resume.bullets)
    const lower = resume.text.toLowerCase()
    const filler = FILLER_PHRASES.filter((p) => lower.includes(p))

    const formatScore = clamp(100 * checks.reduce((s, c) => s + c.weight * val(c.status), 0) / checks.reduce((s, c) => s + c.weight, 0))
    const completenessScore = completeness.reduce((s, c) => s + (c.ok ? c.points : 0), 0)
    const contentScoreNow = contentScore(bullets, filler.length, resume.pronouns)
    const health = clamp(WEIGHTS.format * formatScore + WEIGHTS.content * contentScoreNow + WEIGHTS.completeness * completenessScore)

    const resumeHits = indexResumeSkills(resume)
    const resumeTokens = tokenize(resume.text)
    const readable = checks.find((c) => c.id === 'readable').status !== 'fail'

    let keywords = null; let title = null; let experience = null; let match = null
    if (job) {
        const items = job.terms.map((t) => ({ ...t, ...matchTerm(t, resume, resumeHits, resumeTokens) }))
        const total = items.reduce((s, t) => s + t.weight, 0) || 1
        const earned = items.reduce((s, t) => s + t.weight * t.credit, 0)
        const keywordScore = items.length ? (earned / total) * 100 : 70
        const tierStats = (tier) => { const list = items.filter((t) => t.tier === tier); return { total: list.length, found: list.filter((t) => t.credit >= 0.7).length, partial: list.filter((t) => t.credit > 0 && t.credit < 0.7).length } }
        keywords = { score: clamp(keywordScore), items, total, required: tierStats('required'), responsibilities: tierStats('responsibilities'), preferred: tierStats('preferred'),
            found: items.filter((t) => t.credit >= 0.7), partial: items.filter((t) => t.credit > 0 && t.credit < 0.7), missing: items.filter((t) => t.credit === 0),
            listedOnly: items.filter((t) => t.level === 'listed' && t.kind === 'skill' && t.tier !== 'preferred') }
        title = titleFit(job, resume, resumeHits)
        experience = experienceFit(job, resume)
        const parts = [[keywords.score, WEIGHTS.keywords], [experience.score, WEIGHTS.experience]]
        if (title) parts.push([title.score, WEIGHTS.title])
        const wsum = parts.reduce((s, [, w]) => s + w, 0)
        match = clamp(parts.reduce((s, [v, w]) => s + v * w, 0) / wsum)
    }
    let overall = job ? WEIGHTS.match * match + WEIGHTS.health * health : health
    if (!readable) overall = Math.min(overall, 20)
    overall = clamp(overall)

    // ---- what to do first, each with the points it is worth ----
    const actions = []
    const fitShare = job ? WEIGHTS.match * WEIGHTS.keywords : 0
    if (job && keywords) {
        const missing = keywords.missing.filter((t) => t.kind === 'skill' || t.tier !== 'preferred').sort((a, b) => b.weight - a.weight)
        for (const t of missing.slice(0, 8)) {
            const gain = (t.weight / keywords.total) * fitShare * 100
            actions.push({ kind: 'keyword', priority: t.cat === 'soft' || t.tier === 'preferred' ? 'low' : t.tier === 'required' ? 'high' : 'medium', title: `Add "${t.name}"`, detail: howToAdd(t), gain: round(gain, 1), term: t.name })
        }
        for (const t of keywords.listedOnly.slice(0, 3)) {
            const gain = (t.weight / keywords.total) * (CREDIT.demonstrated - CREDIT.listed) * fitShare * 100
            actions.push({ kind: 'demonstrate', priority: 'medium', title: `Show "${t.name}" in a bullet`, detail: `"${t.name}" is only in your skills list. Systems and recruiters trust a skill more when a job or project bullet shows it in use.`, gain: round(gain, 1), term: t.name })
        }
        if (experience.yearsFit < 0.85 && job.requiredYears) actions.push({ kind: 'experience', priority: 'medium', title: 'Make your experience easier to count', detail: `The job asks for ${job.requiredYears}+ years and your resume reads as about ${experience.years}. Check every job has a start and end date, and include internships, freelance work and relevant projects with dates.`, gain: round(WEIGHTS.match * WEIGHTS.experience * 0.75 * (1 - experience.yearsFit) * 100, 1) })
        if (title && title.score < 70 && job.title) actions.push({ kind: 'title', priority: 'medium', title: `Mirror the job title "${job.title}"`, detail: 'Your most recent job titles do not clearly resemble this role. Use the closest accurate title (for example "Backend Engineer (Node.js)") in your summary or headline.', gain: round(WEIGHTS.match * WEIGHTS.title * (100 - title.score) * 0.5, 1) })
    }
    const formatShare = WEIGHTS.health * WEIGHTS.format
    const wTotal = checks.reduce((s, c) => s + c.weight, 0)
    for (const c of checks.filter((x) => x.status !== 'pass')) actions.push({ kind: 'format', priority: c.status === 'fail' ? 'high' : 'medium', title: c.label, detail: `${c.detail} ${c.fix}`, gain: round((c.weight / wTotal) * (1 - val(c.status)) * formatShare * 100, 1) })
    for (const c of completeness.filter((x) => !x.ok)) actions.push({ kind: 'complete', priority: c.points >= 15 ? 'high' : 'medium', title: `Add: ${c.label}`, detail: c.fix, gain: round(c.points / 100 * WEIGHTS.completeness * WEIGHTS.health * 100, 1) })
    if (bullets.n && bullets.metricRatio < 0.5) {
        const better = contentScore(bullets, filler.length, resume.pronouns, { metricRatio: 0.5 }) - contentScoreNow
        actions.push({ kind: 'content', priority: bullets.metricRatio < 0.25 ? 'high' : 'medium', title: 'Put numbers in your bullets', detail: `Only ${Math.round(bullets.metricRatio * 100)}% of your bullets contain a number. Aim for at least half: users, money saved, time cut, volume handled.`, gain: round(better * WEIGHTS.content * WEIGHTS.health, 1) })
    }
    if (bullets.n && bullets.weakRatio > 0.1) actions.push({ kind: 'content', priority: 'medium', title: 'Replace weak openings', detail: `${bullets.rows.filter((r) => r.weak).length} bullets start with phrases like "Responsible for" or "Worked on". Open with what you did.`, gain: round(Math.min(20, bullets.weakRatio * 40) * WEIGHTS.content * 0.2 * WEIGHTS.health, 1) })
    if (filler.length) actions.push({ kind: 'content', priority: 'low', title: 'Cut filler phrases', detail: `Remove phrases like "${filler.slice(0, 3).join('", "')}". They fill space and say nothing a recruiter can verify.`, gain: round(Math.min(12, filler.length * 3) * WEIGHTS.content * WEIGHTS.health, 1) })
    const order = { high: 0, medium: 1, low: 2 }
    actions.sort((a, b) => order[a.priority] - order[b.priority] || b.gain - a.gain)

    // ---- the job ad with found and missing skills marked ----
    const highlights = []
    if (job && keywords) {
        const spans = []
        for (const t of keywords.items) for (const m of t.mentions || []) spans.push({ start: m.start, end: m.end, status: t.credit >= 0.7 ? 'found' : t.credit > 0 ? 'partial' : 'missing' })
        spans.sort((a, b) => a.start - b.start || b.end - a.end)
        let at = 0
        for (const sp of spans) {
            if (sp.start < at) continue
            if (sp.start > at) highlights.push({ text: job.text.slice(at, sp.start) })
            highlights.push({ text: job.text.slice(sp.start, sp.end), status: sp.status })
            at = sp.end
        }
        if (at < job.text.length) highlights.push({ text: job.text.slice(at) })
    }

    // ---- what the resume shows, grouped, and what the job did not ask for ----
    const shown = [...resumeHits.entries()].map(([name, list]) => ({ name, cat: SKILLS.find((s) => s.name === name)?.cat, count: list.length, asked: !!keywords?.items.some((t) => t.name === name && t.credit >= 0.7) }))
    shown.sort((a, b) => b.count - a.count)

    return {
        hasJob: !!job, overall: round(overall), grade: gradeFor(overall),
        match: job ? { score: round(match), keywords: round(keywords.score), title: title ? round(title.score) : null, experience: round(experience.score) } : null,
        health: { score: round(health), format: round(formatScore), content: round(contentScoreNow), completeness: round(completenessScore) },
        keywords, title, experience, checks, completeness, bullets, filler, actions, highlights, shown,
        parsed: {
            contact: resume.contact, years: resume.experience.years, entries: resume.entries.map((e) => ({ title: e.title, company: e.company, range: e.range, months: e.months, intern: e.intern, current: e.current })),
            education: resume.education, bestDegree: resume.bestDegree, listedSkills: [...new Set(resume.listedSkills)].slice(0, 60), sections: resume.sections.filter((s) => s.id !== 'header').map((s) => s.id), personalDetails: resume.personalDetails,
        },
        job: job ? { title: job.title, seniority: job.seniority?.id || null, requiredYears: job.requiredYears, education: job.education, fresher: job.fresher, termCount: job.terms.length } : null,
        stats: { words: wordCount(resume.text), categoryLabels: CATEGORY_LABEL },
    }
}
