// Reads a resume the way an applicant tracking system does: split it into sections by their headings, pull out contact details,
// work out where each job starts and ends, and measure the experience. Everything here is plain text in, plain data out.
import { DEGREES, PERSONAL_DETAIL_PATTERNS, SECTION_HEADINGS, JOB_TITLE_WORDS, SENIORITY } from './lexicon.js'
import { normalizeText } from './text.js'

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 }
const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)'
const DATE = `(?:${MONTH}\\.?,?\\s*['’]?\\d{2,4}|\\d{1,2}\\s*[/.-]\\s*(?:19|20)\\d{2}|(?:19|20)\\d{2}\\s*[/.-]\\s*\\d{1,2}(?!\\d)|(?:19|20)\\d{2})`
const NOW = '(?:present|current|currently|till date|till now|to date|now|ongoing|today|date|till present)'
const RANGE_RE = new RegExp(`(${DATE})\\s*(?:-|to|until|till|through|→)\\s*(${DATE}|${NOW})`, 'i')
const BULLET_RE = /^[\s]*([•●▪■◦‣○⁃▸►➢➤→✓✔·∙◆❖*\-–>]|[-]|o(?=\s)|\d{1,2}[.)](?=\s))\s*/

const trimHeading = (line) => line.replace(/[:\-–|_*#=\s•]+$/g, '').replace(/^[\s#*=_\-•]+/g, '').trim()

// "E X P E R I E N C E" and "W O R K  E X P E R I E N C E" are common in designed templates; read them as words.
const SPACED = /^(?:[A-Za-z]\s+){3,}[A-Za-z]$/

const HEADING_LOOKUP = (() => {
    const map = new Map()
    for (const [id, names] of Object.entries(SECTION_HEADINGS)) for (const n of names) map.set(n, id)
    return map
})()

const HEADING_NOSPACE = (() => { const m = new Map(); for (const [k, v] of HEADING_LOOKUP) m.set(k.replace(/\s/g, ''), v); return m })()

export const headingOf = (line) => {
    const raw = trimHeading(String(line))
    if (!raw || raw.length > 60) return null
    if (SPACED.test(raw)) return HEADING_NOSPACE.get(raw.replace(/[^A-Za-z]/g, '').toLowerCase().replace(/and/g, 'and')) || null
    const t = raw
    if (t.length > 44 || t.split(/\s+/).length > 6) return null
    const key = t.toLowerCase().replace(/&/g, ' and ').replace(/[/,]/g, ' and ').replace(/[^a-z\s]/g, '').replace(/\s+/g, ' ').trim()
    return HEADING_LOOKUP.get(key) || null
}

const parseDate = (raw, { end = false, now } = {}) => {
    const s = String(raw).trim().toLowerCase()
    if (new RegExp(`^${NOW}$`, 'i').test(s)) return { y: now.getFullYear(), m: now.getMonth() + 1, present: true, exact: true }
    let m = s.match(new RegExp(`^(${MONTH})\\.?,?\\s*['’]?(\\d{2,4})$`, 'i'))
    if (m) { let y = Number(m[2]); if (y < 100) y += y > 60 ? 1900 : 2000; return { y, m: MONTHS[m[1].slice(0, 3).toLowerCase()], exact: true } }
    m = s.match(/^(\d{1,2})\s*[/.-]\s*((?:19|20)\d{2})$/)
    if (m) return { y: Number(m[2]), m: Math.min(12, Math.max(1, Number(m[1]))), exact: true }
    m = s.match(/^((?:19|20)\d{2})\s*[/.-]\s*(\d{1,2})$/)
    if (m) return { y: Number(m[1]), m: Math.min(12, Math.max(1, Number(m[2]))), exact: true }
    m = s.match(/^((?:19|20)\d{2})$/)
    if (m) return { y: Number(m[1]), m: end ? 12 : 1, exact: false }
    return null
}

const EDU_WORDS = /\b(b\.?\s?tech|bachelor|master|m\.?\s?tech|mba|diploma|hsc|ssc|cgpa|gpa|university|college|school|institute|class (x|xii)|12th|10th|b\.?\s?e\b|b\.?\s?sc|m\.?\s?sc|b\.?\s?com|bca|mca|ph\.?d)\b/i

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/
const PHONE_RE = /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,5}\)?[\s.-]?){1,3}\d{3,5}/g
const LINKEDIN_RE = /(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/(?:in|pub)\/[A-Za-z0-9_%-]+\/?/i
const GITHUB_RE = /(?:https?:\/\/)?(?:www\.)?github\.com\/[A-Za-z0-9_-]+/i
const URL_RE = /(?:https?:\/\/|www\.)[^\s,;)]+/i

const findPhone = (text) => {
    const m = text.match(PHONE_RE) || []
    for (const raw of m) {
        const digits = raw.replace(/\D/g, '')
        if (digits.length >= 10 && digits.length <= 13 && !/^(19|20)\d{2}(19|20)\d{2}/.test(digits)) return raw.trim()
    }
    return null
}

const looksLikeName = (line) => {
    const t = line.trim().replace(/^name\s*:\s*/i, '')
    if (t.length < 3 || t.length > 40) return null
    if (/[0-9@/\\|]/.test(t) || headingOf(t)) return null
    if (/\b(resume|curriculum|vitae|cv|profile|email|phone|mobile|address|engineer|developer|manager|analyst|student|fresher|objective|summary)\b/i.test(t)) return null
    const words = t.split(/\s+/)
    if (words.length < 2 || words.length > 4) return null
    if (!words.every((w) => /^[A-Za-z][A-Za-z.'-]*$/.test(w))) return null
    return t
}

const titleFrom = (text) => {
    const cleaned = text.replace(RANGE_RE, ' ').replace(new RegExp(DATE, 'gi'), ' ').replace(/[|•·,;@]+/g, ' | ').replace(/\s+/g, ' ').trim()
    const parts = cleaned.split(/\s\|\s|\sat\s|\s-\s/i).map((p) => p.replace(/^[-|\s]+|[-|\s]+$/g, '')).filter(Boolean)
    const hasTitle = (p) => p.toLowerCase().split(/\W+/).some((w) => JOB_TITLE_WORDS.has(w))
    const title = parts.find(hasTitle) || parts[0] || ''
    const company = parts.find((p) => p !== title && !hasTitle(p)) || parts.find((p) => p !== title) || ''
    return { title: title.slice(0, 90), company: company.slice(0, 90) }
}

const monthIndex = (d) => d.y * 12 + (d.m - 1)

const mergeMonths = (ranges) => {
    const sorted = ranges.filter((r) => r.end >= r.start).sort((a, b) => a.start - b.start)
    let total = 0; let cur = null
    for (const r of sorted) {
        if (!cur) cur = { ...r }
        else if (r.start <= cur.end + 1) cur.end = Math.max(cur.end, r.end)
        else { total += cur.end - cur.start + 1; cur = { ...r } }
    }
    if (cur) total += cur.end - cur.start + 1
    return total
}

export function parseResume(rawText, { now = new Date() } = {}) {
    const text = normalizeText(rawText)
    const lines = []
    let offset = 0
    for (const raw of text.split('\n')) {
        lines.push({ text: raw.trim(), start: offset, end: offset + raw.length })
        offset += raw.length + 1
    }

    // ---- sections ----
    const sections = []
    let current = { id: 'header', title: '', from: 0, to: lines.length - 1, headingLine: -1 }
    sections.push(current)
    lines.forEach((l, i) => {
        const id = l.text ? headingOf(l.text) : null
        if (id && !(id === 'languages' && sections.some((s) => s.id === 'languages') && i < 6)) {
            current.to = i - 1
            current = { id, title: trimHeading(l.text), from: i + 1, to: lines.length - 1, headingLine: i }
            sections.push(current)
        }
    })
    const sectionOfLine = (i) => { for (let k = sections.length - 1; k >= 0; k -= 1) if (i >= (sections[k].headingLine >= 0 ? sections[k].headingLine : 0)) return sections[k]; return sections[0] }
    const sectionAt = (charOffset) => {
        let lo = 0; let hi = lines.length - 1; let idx = 0
        while (lo <= hi) { const mid = (lo + hi) >> 1; if (lines[mid].start <= charOffset) { idx = mid; lo = mid + 1 } else hi = mid - 1 }
        return sectionOfLine(idx).id
    }
    const get = (id) => sections.filter((s) => s.id === id)
    const linesOf = (sec) => lines.slice(sec.from, sec.to + 1).filter((l) => l.text)

    // ---- contact ----
    const headBlock = lines.slice(0, 14).map((l) => l.text).join('\n')
    const email = (text.match(EMAIL_RE) || [])[0] || null
    const phone = findPhone(headBlock) || findPhone(text)
    const linkedin = (text.match(LINKEDIN_RE) || [])[0] || null
    const github = (text.match(GITHUB_RE) || [])[0] || null
    const website = (text.replace(LINKEDIN_RE, '').replace(GITHUB_RE, '').match(URL_RE) || [])[0] || null
    let name = null
    for (const l of lines.slice(0, 8)) { name = looksLikeName(l.text); if (name) break }

    // ---- jobs: every line with a date range starts one ----
    const expSections = [...get('experience')]
    const inEducation = (i) => ['education', 'certifications'].includes(sectionOfLine(i).id)
    const candidateLines = []
    lines.forEach((l, i) => {
        if (!l.text) return
        const id = sectionOfLine(i).id
        if (expSections.length) { if (id !== 'experience') return } else if (['education', 'certifications', 'achievements', 'declaration', 'publications'].includes(id) || inEducation(i)) return
        if (!expSections.length && EDU_WORDS.test(l.text)) return
        if (RANGE_RE.test(l.text)) candidateLines.push(i)
    })
    const entries = []
    const intervals = []
    const internIntervals = []
    candidateLines.forEach((i, k) => {
        const m = lines[i].text.match(RANGE_RE)
        const a = parseDate(m[1], { now }); const b = parseDate(m[2], { end: true, now })
        if (!a || !b) return
        if (a.y < 1975 || a.y > now.getFullYear() + 1) return
        let s = monthIndex(a); let e = monthIndex(b)
        if (e < s && a.exact === false && b.exact === false) return
        if (e < s) return
        if (!a.exact && !b.exact) e = Math.max(s + 5, e - 12 + 1)        // "2019 - 2021": the months are unknown, count a conservative span
        const nextStart = candidateLines[k + 1] ?? lines.length
        const sameLine = lines[i].text.replace(m[0], ' ').replace(/[|,\-–\s]+/g, ' ').trim()
        const prev = (() => { for (let j = i - 1; j >= Math.max(0, i - 2); j -= 1) if (lines[j].text && !BULLET_RE.test(lines[j].text) && !headingOf(lines[j].text)) return lines[j].text; return '' })()
        const tcLine = sameLine.length >= 3 ? lines[i].text : prev
        const { title, company } = titleFrom(tcLine || '')
        const body = []
        for (let j = i + 1; j < Math.min(nextStart, lines.length); j += 1) {
            if (headingOf(lines[j].text)) break
            if (lines[j].text) body.push(lines[j].text)
        }
        const intern = /\bintern(ship)?\b|\btrainee\b|\bapprentice\b/i.test(`${title} ${lines[i].text} ${prev}`)
        const entry = { title, company, range: m[0], startIdx: s, endIdx: e, months: e - s + 1, current: !!b.present, intern, line: i, body }
        entries.push(entry)
        ;(intern ? internIntervals : intervals).push({ start: s, end: e })
    })
    const fullMonths = mergeMonths(intervals)
    const internMonths = mergeMonths(internIntervals)
    const allMonths = mergeMonths([...intervals, ...internIntervals])
    const experienceMonths = fullMonths + 0.5 * Math.max(0, internMonths - Math.max(0, fullMonths + internMonths - allMonths))
    const years = Math.round((experienceMonths / 12) * 10) / 10

    // ---- bullets (wrapped lines are joined back together) ----
    const bulletSections = new Set(['experience', 'projects', 'achievements', 'summary', 'header', 'declaration'])
    const bullets = []
    let cur = null
    const flush = () => { if (cur && cur.text.split(/\s+/).length >= 4) bullets.push(cur); cur = null }
    lines.forEach((l, i) => {
        const sec = sectionOfLine(i)
        if (!l.text || !['experience', 'projects', 'achievements'].includes(sec.id) || i === sec.headingLine) { flush(); return }
        if (headingOf(l.text)) { flush(); return }
        const isBullet = BULLET_RE.test(l.text)
        const clean = l.text.replace(BULLET_RE, '').trim()
        if (isBullet) { flush(); cur = { text: clean, section: sec.id, line: i } ; return }
        const dated = RANGE_RE.test(l.text)
        if (cur && !dated && /^[a-z(,;&]/.test(clean)) { cur.text += ` ${clean}`; return }
        if (cur && !dated && cur.text.length > 70 && !/[.!?;]$/.test(cur.text) && clean.split(/\s+/).length > 2 && !/^[A-Z][A-Za-z&.,' -]{2,40}$/.test(clean)) { cur.text += ` ${clean}`; return }
        flush()
        // an unmarked sentence inside a job still describes what the person did
        if (!dated && clean.split(/\s+/).length >= 8 && /[a-z]/.test(clean)) cur = { text: clean, section: sec.id, line: i, unmarked: true }
    })
    flush()

    // ---- skills listed in a skills section ----
    const listedSkills = []
    for (const sec of get('skills')) {
        for (const l of linesOf(sec)) {
            const body = l.text.replace(BULLET_RE, '').replace(/^[A-Za-z][A-Za-z &/]{2,30}:\s*/, '')
            for (const part of body.split(/[,;|•·]|\s{2,}|\s\/\s/)) {
                const t = part.replace(/^[\s\-–]+|[\s.]+$/g, '').trim()
                if (t.length >= 2 && t.length <= 40 && t.split(/\s+/).length <= 5) listedSkills.push(t)
            }
        }
    }

    // ---- education ----
    const education = []
    let bestDegree = null
    for (const sec of get('education')) {
        for (const l of linesOf(sec)) {
            for (const d of DEGREES) if (d.re.test(l.text) && d.id !== 'school') { education.push({ level: d.level, label: d.label, line: l.text.slice(0, 140), year: (l.text.match(/\b(19|20)\d{2}\b/g) || []).pop() || null }); break }
        }
    }
    if (!education.length) {
        for (const l of lines) for (const d of DEGREES) if (d.id !== 'school' && d.re.test(l.text) && EDU_WORDS.test(l.text)) { education.push({ level: d.level, label: d.label, line: l.text.slice(0, 140), year: null }); break }
    }
    for (const e of education) if (!bestDegree || e.level > bestDegree.level) bestDegree = e

    // ---- things worth flagging ----
    const personalDetails = PERSONAL_DETAIL_PATTERNS.filter((p) => p.re.test(text)).map((p) => p.label)
    const bodyForPronouns = bullets.map((b) => b.text).join(' ') + ' ' + get('summary').flatMap(linesOf).map((l) => l.text).join(' ')
    const pronouns = (bodyForPronouns.match(/\b(I|my|me|myself)\b/g) || []).length
    const titles = entries.map((e) => e.title).filter(Boolean)

    // the date styles in use, so a mix can be called out
    const dateStyles = new Set()
    for (const e of entries) {
        if (new RegExp(MONTH, 'i').test(e.range)) dateStyles.add(/\b[A-Za-z]{4,}\b/.test(e.range.replace(/present|current/i, '')) ? 'month-name' : 'month-short')
        else if (/\d{1,2}\s*[/.-]\s*\d{4}/.test(e.range)) dateStyles.add('numeric')
        else dateStyles.add('year')
    }
    const seniorityInTitles = SENIORITY.filter((s) => titles.some((t) => s.re.test(t))).map((s) => s.level)

    return {
        text, lines, sections, sectionAt, entries, bullets, listedSkills, education, bestDegree, titles, seniorityInTitles,
        contact: { name, email, phone, linkedin, github, website },
        experience: { fullMonths, internMonths, years, entryCount: entries.length, current: entries.some((e) => e.current) },
        personalDetails, pronouns, dateStyles: [...dateStyles],
        summaryWords: get('summary').flatMap(linesOf).join(' ').split(/\s+/).filter(Boolean).length,
        has: (id) => get(id).some((s) => linesOf(s).length > 0),
    }
}
