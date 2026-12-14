// Reads a job description: which skills it asks for and how firmly (required, preferred or just mentioned), the title and seniority,
// the years of experience and the education it wants. Boilerplate (benefits, "about us", equal-opportunity text) is not read for skills.
import { AD_VERBS_AND_LEVELS, DEGREES, GENERIC_KEYWORD_STOP, JOB_TITLE_WORDS, SENIORITY, SKILLS, STOPWORDS } from './lexicon.js'
import { findAll, normalizeText, stem, tokenize } from './text.js'

const H_REQUIRED = /^(key )?(requirements?|qualifications?|minimum qualifications?|basic qualifications?|required (skills|qualifications|experience)|must[- ]haves?|what you('|’)?ll need|what you need|what we('|’)?re looking for|who you are|about you|you have|skills( and experience| required)?|technical skills|your profile|desired (skills|profile)|experience required|candidate profile|eligibility|what you bring|you bring|ideal candidate|your background|skills (and|&) qualifications)\b/i
const H_PREFERRED = /\b(preferred|nice[- ]to[- ]haves?|bonus( points)?|good to have|desirable|a plus|plus points?|additional (skills|qualifications)|extra credit|it would be great|would be an advantage)\b/i
const H_RESP = /\b(responsibilit|what you('|’)?ll do|your role|the role|duties|day[- ]to[- ]day|key (accountabilities|result areas)|job description|what you will do|in this role|the opportunity|your impact|about the job|job summary|role overview|scope of work)\b/i
const H_IGNORE = /\b(benefits|perks|what we offer|about (us|the company|the team|our)|who we are|our (culture|values|mission|story|company)|equal opportunity|eeo|diversity|inclusion|compensation|salary|how to apply|why join|life at|disclaimer|privacy|we are an|working at|our commitment)\b/i

const CUE_PREFERRED = /\b(nice to have|preferred|a plus|bonus|ideally|desirable|good to have|an advantage|beneficial|is a plus|are a plus|would be a plus|plus points?)\b/i
const CUE_REQUIRED = /\b(must|required|mandatory|essential|minimum|need to have|should have|proficien(t|cy)|expert(ise)?|strong|hands-on|solid)\b/i

// A heading is a short line that ends in a colon, or one that names a known part of a job ad ("Requirements", "Nice to have", "About us").
const KNOWN_HEAD = /^(key )?(requirements?|qualifications?|minimum qualifications?|basic qualifications?|required\b.*|must[- ]haves?|what you.{0,3}ll (need|do|bring)|what you (need|will do|bring)|what we.{0,3}re looking for|who you are|about\b.*|you have|skills\b.*|technical skills|your profile|desired\b.*|experience required|candidate profile|eligibility|ideal candidate|your background|preferred\b.*|nice[- ]to[- ]haves?|bonus( points)?|good[- ]to[- ]haves?|desirable|additional\b.*|extra credit|responsibilit\w*.*|your role|the role|duties|day[- ]to[- ]day|key (accountabilities|result areas)|job (description|summary)|in this role|the opportunity|your impact|role overview|scope of work|benefits|perks|what we offer|who we are|our (culture|values|mission|story|company)|equal opportunity.*|diversity.*|compensation.*|how to apply|why join.*|life at.*)$/i
const isHeadingLine = (t) => {
    if (!t || t.length > 72 || /^([\u2022*\u25CF-]|\d+[.)])\s/.test(t)) return false
    if (/:\s*$/.test(t)) return true
    if (/[.!?,;]$/.test(t) || t.split(/\s+/).length > 8) return false
    return KNOWN_HEAD.test(t.replace(/[:*#]+$/g, '').trim())
}

const tierOfHeading = (t) => {
    const s = t.replace(/[:*#]+$/g, '').trim()
    if (/^about\b/i.test(s) && !/^about (you|the role|the job|this role|the position|the opportunity)\b/i.test(s)) return 'ignore'
    if (H_IGNORE.test(s)) return 'ignore'
    if (H_PREFERRED.test(s)) return 'preferred'
    if (H_REQUIRED.test(s)) return 'required'
    if (H_RESP.test(s)) return 'responsibilities'
    return null
}

const STOP_STEMS = new Set([...GENERIC_KEYWORD_STOP, ...AD_VERBS_AND_LEVELS].map((w) => stem(w)))
const BASE = { required: 1, responsibilities: 0.75, body: 0.65, preferred: 0.4 }
const RANK = { preferred: 0, body: 1, responsibilities: 2, required: 3 }

const cleanTitle = (s) => s.replace(/\(.*?\)/g, ' ').replace(/\b(remote|hybrid|onsite|on-site|full[- ]time|part[- ]time|contract|permanent)\b/gi, ' ').replace(/\s[|–—@-]\s.*$/, '').replace(/\s+/g, ' ').trim()

const findTitle = (lines) => {
    for (const l of lines.slice(0, 40)) {
        const m = l.text.match(/^(?:job\s*title|position|role|designation|opening)\s*[:\-]\s*(.{3,90})$/i)
        if (m) return cleanTitle(m[1])
    }
    for (const l of lines.slice(0, 6)) {
        const t = l.text
        if (!t || t.length > 90 || /[.!?]$/.test(t) || /^(about|we |we'|our |join )/i.test(t)) continue
        if (t.toLowerCase().split(/\W+/).some((w) => JOB_TITLE_WORDS.has(w))) return cleanTitle(t)
    }
    return ''
}

const DEGREE_LINE = /\b(degree|bachelor|master|b\.?\s?tech|m\.?\s?tech|b\.?\s?e\b|mba|ph\.?d|diploma|graduates?|b\.?\s?sc|m\.?\s?sc|bca|mca)\b/i
const YEARS_RE = /(\d{1,2})\s*(?:\+|plus)?\s*(?:(?:-|to)\s*(\d{1,2})\s*)?\+?\s*(?:years?|yrs?)\b/gi

export function parseJob(rawText) {
    const text = normalizeText(rawText)
    const lines = []
    let offset = 0
    for (const raw of text.split('\n')) { lines.push({ text: raw.trim(), start: offset, end: offset + raw.length }); offset += raw.length + 1 }

    // tier of every line
    let tier = 'body'
    const tiers = []
    lines.forEach((l, i) => {
        const head = isHeadingLine(l.text)
        if (head) { const t = tierOfHeading(l.text); if (t) { tier = t === 'ignore' ? 'ignore' : t; tiers.push('heading'); return } else if (/:\s*$/.test(l.text)) { tier = tier === 'ignore' ? 'body' : tier } }
        let t = tier
        if (t !== 'ignore') {
            if (CUE_PREFERRED.test(l.text)) t = 'preferred'
            else if (t === 'body' && CUE_REQUIRED.test(l.text)) t = 'required'
        }
        tiers.push(t)
    })
    const tierAt = (charOffset) => {
        let lo = 0; let hi = lines.length - 1; let idx = 0
        while (lo <= hi) { const mid = (lo + hi) >> 1; if (lines[mid].start <= charOffset) { idx = mid; lo = mid + 1 } else hi = mid - 1 }
        return tiers[idx]
    }

    const title = findTitle(lines)
    const titleLower = title.toLowerCase()

    // ---- named skills ----
    const raw = []
    for (const s of SKILLS) {
        const hits = findAll(text, [s.name, ...s.aliases])
        for (const h of hits) { const t = tierAt(h.start); if (t === 'ignore' || t === 'heading') continue; raw.push({ skill: s, start: h.start, end: h.end, tier: t }) }
    }
    // a skill inside a longer skill ("React" in "React Native") is not mentioned on its own
    const kept = raw.filter((a) => !raw.some((b) => b !== a && b.skill !== a.skill && b.start <= a.start && b.end >= a.end && (b.end - b.start) > (a.end - a.start)))
    const bySkill = new Map()
    for (const h of kept) {
        const e = bySkill.get(h.skill.name) || { skill: h.skill, tier: 'preferred', mentions: [], inTitle: false }
        e.mentions.push({ start: h.start, end: h.end, tier: h.tier })
        bySkill.set(h.skill.name, e)
    }
    const terms = []
    for (const e of bySkill.values()) {
        const freq = e.mentions.length
        // the highest tier among the mentions decides
        const tierBest = e.mentions.reduce((best, m) => (RANK[m.tier] > RANK[best] ? m.tier : best), e.mentions[0].tier)
        const inTitle = !!title && [e.skill.name, ...e.skill.aliases].some((n) => titleLower.includes(n.toLowerCase()) && n.length > 2)
        const weight = BASE[tierBest] * (1 + 0.2 * (Math.min(freq, 4) - 1)) * e.skill.weight + (inTitle ? 0.35 : 0)
        terms.push({ name: e.skill.name, kind: 'skill', cat: e.skill.cat, aliases: e.skill.aliases, tier: tierBest, freq, inTitle, weight, mentions: e.mentions })
    }

    // ---- other keywords the vocabulary does not know ----
    const covered = kept.map((k) => [k.start, k.end])
    const isCovered = (a, b) => covered.some(([s, e]) => a < e && b > s)
    const phrases = new Map()
    lines.forEach((l, i) => {
        if (!l.text || ['ignore', 'heading'].includes(tiers[i]) || DEGREE_LINE.test(l.text)) return
        const line = l.text.replace(/^[•*\-\d.)\s]+/, '')
        const re = /[A-Za-z][A-Za-z0-9'&/-]*/g
        let m; let chunk = []
        const push = () => {
            const n = chunk.length
            for (let len = Math.min(3, n); len >= 1; len -= 1) {
                for (let k = 0; k + len <= n; k += 1) {
                    const words = chunk.slice(k, k + len)
                    if (isCovered(l.start + words[0].start, l.start + words[len - 1].end)) continue
                    const stems = words.map((w) => stem(w.raw))
                    const key = stems.join(' ')
                    const p = phrases.get(key) || { key, words: words.map((w) => w.raw), n: len, freq: 0, tiers: [], cap: 0, inTitle: false }
                    p.freq += 1; p.tiers.push(tiers[i])
                    if (words.every((w) => /^[A-Z]/.test(w.raw))) p.cap += 1
                    phrases.set(key, p)
                }
            }
            chunk = []
        }
        while ((m = re.exec(line)) !== null) {
            const w = m[0]; const lw = w.toLowerCase().replace(/['&/-]+$/g, '')
            const content = lw.length >= 3 && !STOPWORDS.has(lw) && !GENERIC_KEYWORD_STOP.has(lw) && !STOP_STEMS.has(stem(lw)) && !/^\d/.test(lw)
            if (content) chunk.push({ raw: w, start: m.index, end: m.index + w.length })
            else push()
            const after = line[m.index + w.length]
            if (after && /[,;:.()|]/.test(after)) push()
        }
        push()
    })
    const generic = []
    for (const p of phrases.values()) {
        const inTitle = !!title && p.key.split(' ').every((s) => tokenize(title).some((t) => t.stem === s))
        const required = p.tiers.filter((t) => t === 'required').length
        const qualifies = p.n === 1 ? (p.freq >= 3 || (p.freq >= 2 && required >= 1 && p.words[0].length >= 6)) : (p.freq >= 2 || (p.cap >= 1 && required >= 1))
        if (!qualifies) continue
        if (p.words.some((w) => w.length < 3)) continue
        const score = p.freq * (1 + 0.6 * (p.n - 1)) + (inTitle ? 2 : 0) + p.cap * 0.5
        generic.push({ ...p, inTitle, score, tierBest: p.tiers.reduce((b, t) => (RANK[t] > RANK[b] ? t : b), p.tiers[0]) })
    }
    generic.sort((a, b) => b.score - a.score)
    const chosen = []
    for (const g of generic) {
        if (chosen.length >= 14) break
        // "stakeholder management" makes "stakeholder" and "management" redundant
        if (chosen.some((c) => c.key.includes(g.key) || g.key.includes(c.key))) continue
        chosen.push(g)
    }
    for (const g of chosen) {
        const name = g.words.map((w) => (w === w.toUpperCase() && w.length <= 5 ? w : w.toLowerCase())).join(' ')
        const weight = BASE[g.tierBest] * (1 + 0.2 * (Math.min(g.freq, 4) - 1)) * 0.7 + (g.inTitle ? 0.3 : 0)
        terms.push({ name, kind: 'keyword', cat: 'keyword', aliases: [], stems: g.key.split(' '), tier: g.tierBest, freq: g.freq, inTitle: g.inTitle, weight, mentions: [] })
    }

    // ---- experience asked for ----
    const yearsGeneral = []
    const yearsBySkill = {}
    const skillNames = SKILLS.map((x) => x.name).filter((n) => n.length > 2)
    lines.forEach((l, i) => {
        if (!l.text || ['ignore', 'heading'].includes(tiers[i]) || !/\bexp(erience)?\b/i.test(l.text)) return
        let m
        YEARS_RE.lastIndex = 0
        while ((m = YEARS_RE.exec(l.text)) !== null) {
            const min = Number(m[1]); if (min > 40) continue
            const head = l.text.slice(Math.max(0, m.index - 40), m.index)
            const after = l.text.slice(m.index + m[0].length, m.index + m[0].length + 80)
            if (/\b(age|aged)\b/i.test(head) || /^\s*(ago|old|warranty)/i.test(after) || /\b(up to|upto|maximum|max|less than|below|under|not more than)\s*$/i.test(head)) continue
            const hit = findAll(after, skillNames).sort((a, b) => a.start - b.start)[0]
            const range = { min, max: m[2] ? Number(m[2]) : null }
            // "5+ years of Python experience" is about Python; "5+ years of experience" is about the job
            if (hit && hit.start < 50 && !/\b(total|overall|professional|relevant|industry|work)\b/i.test(after.slice(0, hit.start))) yearsBySkill[after.slice(hit.start, hit.end)] = range
            else yearsGeneral.push({ ...range, tier: tiers[i] })
        }
    })
    const generalReq = yearsGeneral.filter((y) => y.tier !== 'preferred')
    const fresherAd = /\b(freshers?|entry[- ]level|no experience (required|necessary)|0\s*-\s*\d\s*years?|recent graduates?|graduate (engineer )?trainee|campus hiring|up to \d\s*years?)\b/i.test(text)
    const requiredYears0 = generalReq.length ? Math.max(...generalReq.map((y) => y.min)) : (yearsGeneral.length ? Math.min(...yearsGeneral.map((y) => y.min)) : null)
    const fresher = fresherAd
    const requiredYears = fresher && (requiredYears0 === null || requiredYears0 <= 2) ? 0 : requiredYears0

    // ---- education asked for ----
    let education = null
    lines.forEach((l, i) => {
        if (!l.text || ['ignore', 'heading'].includes(tiers[i])) return
        if (!/\b(degree|bachelor|master|b\.?\s?tech|m\.?\s?tech|b\.?\s?e\b|mba|ph\.?d|diploma|graduate|post[- ]?graduate|b\.?\s?sc|m\.?\s?sc|bca|mca)\b/i.test(l.text)) return
        for (const d of DEGREES) {
            if (d.id === 'school' || !d.re.test(l.text)) continue
            const preferred = tiers[i] === 'preferred' || CUE_PREFERRED.test(l.text)
            if (!education || (!preferred && education.preferred) || (preferred === education.preferred && d.level < education.level)) education = { level: d.level, label: d.label, preferred }
            break
        }
    })

    const seniority = (() => { const hay = `${title}\n${lines.slice(0, 3).map((l) => l.text).join(' ')}`; return SENIORITY.filter((s) => s.re.test(hay)).sort((a, b) => b.level - a.level)[0] || null })()

    terms.sort((a, b) => b.weight - a.weight)
    return { text, lines, tiers, title, seniority, requiredYears, yearsBySkill, fresher, education, terms }
}
