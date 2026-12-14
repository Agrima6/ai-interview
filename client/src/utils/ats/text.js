// Text helpers: cleaning what a PDF or Word file gives us, matching a skill (and the other names for it) inside text without
// matching it inside another word, and a small stemmer so "managing", "managed" and "management" count as the same idea.
import { isCaseSensitive } from './lexicon.js'

export const normalizeText = (input) => String(input ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[     ]/g, ' ')
    .replace(/[​-‍﻿­]/g, '')
    .replace(/ﬁ/g, 'fi').replace(/ﬂ/g, 'fl').replace(/ﬀ/g, 'ff')
    .replace(/[‘’‛]/g, "'").replace(/[“”]/g, '"')
    .replace(/[–—‒−]/g, '-')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

export const escapeRegExp = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// One-letter and very short language names are only read as skills when they stand in a list ("Python, C, R") or are called a language.
const CONTEXT_ONLY = new Set(['C', 'R', 'Go'])
const LIST_BEFORE = '(?<=^|[\\s,;(|/•·:-])'
const LIST_AFTER = '(?=\\s*(?:[,;)|/•·]|$)|\\s+(?:programming|language|developer|developers)\\b)'

/** A regular expression that finds `term` as a whole skill: not inside another word, and with spaces, hyphens and slashes interchangeable. */
export const termRegex = (term) => {
    if (CONTEXT_ONLY.has(term)) return new RegExp(`${LIST_BEFORE}${escapeRegExp(term)}${LIST_AFTER}`, 'gm')
    const pieces = String(term).split(/[\s-]+/).filter(Boolean).map((p) => escapeRegExp(p).replace(/\//g, '\\s?/?\\s?'))
    const body = pieces.join('[\\s-]+')
    const endsWithSymbol = /[+#]$/.test(term)
    const after = endsWithSymbol ? '(?![A-Za-z0-9])' : '(?![A-Za-z0-9+#])'
    const cs = isCaseSensitive(term)
    // "code reviews" finds "Code Review"; names that already end in s and symbols are left alone
    const plural = !cs && /[a-z]{3}$/i.test(term) && !/s$/i.test(term) ? '(?:s|es)?' : ''
    return new RegExp(`(?<![A-Za-z0-9])${body}${plural}${after}`, cs ? 'g' : 'gi')
}

/** Every place any of `names` occurs in `text`: [{ start, end, name }]. */
export const findAll = (text, names) => {
    const out = []
    for (const name of names) {
        const re = termRegex(name)
        let m
        while ((m = re.exec(text)) !== null) {
            if (m[0].length === 0) { re.lastIndex += 1; continue }
            out.push({ start: m.index, end: m.index + m[0].length, name })
        }
    }
    // one place found by two spellings ("Microservice" and "Microservices") is one mention: keep the longer
    out.sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start))
    const kept = []
    for (const h of out) { const last = kept[kept.length - 1]; if (last && h.start < last.end && h.name !== undefined && sameFamily(last, h)) continue; kept.push(h) }
    return kept
}
const sameFamily = () => true

// ---- a small stemmer (enough for matching English job words, not a linguistics tool) ----
const IRREGULAR = { people: 'person', children: 'child', analyses: 'analysi', analysis: 'analysi', data: 'data', series: 'series', business: 'busines', process: 'process', processes: 'process' }
export const stem = (word) => {
    let w = String(word).toLowerCase()
    if (IRREGULAR[w]) return IRREGULAR[w]
    if (w.length <= 3) return w
    // 1. plurals, 2. one derivational ending, 3. a trailing e and a doubled consonant, so every form of a word lands on the same stem
    w = w.replace(/ies$/, 'y').replace(/(ss)es$/, '$1').replace(/([^s])s$/, '$1')
    const rules = [[/ational$/, 'ate'], [/ization$/, 'ize'], [/isation$/, 'ize'], [/ations?$/, 'ate'], [/ments?$/, ''], [/ness$/, ''], [/ingly$/, ''], [/ing$/, ''], [/edly$/, ''], [/ed$/, ''],
        [/ers?$/, ''], [/ors?$/, ''], [/ally$/, ''], [/ly$/, ''], [/ity$/, ''], [/ive$/, ''], [/al$/, '']]
    for (const [re, rep] of rules) {
        if (re.test(w)) {
            const next = w.replace(re, rep)
            if (next.length >= (re.source.startsWith('ments') ? 6 : 3)) { w = next; break }
        }
    }
    // "engineering" -> "engineer" -> "engine": a second pass for the endings that stack
    for (const re of [/ers?$/, /ing$/, /ed$/]) if (re.test(w) && w.replace(re, '').length >= 5) { w = w.replace(re, ''); break }
    w = w.replace(/e$/, '')
    return w.replace(/([bdgmnprt])\1$/, '$1')
}

/** Same stem, or one is the other with a short ending left on ("implement" and "implementat"). */
export const stemEq = (a, b) => {
    if (a === b) return true
    const [s1, s2] = a.length <= b.length ? [a, b] : [b, a]
    return s1.length >= 5 && s2.length - s1.length <= 3 && s2.startsWith(s1)
}

/** Words of a text, each with its stem and where it starts: [{ raw, stem, start }]. */
export const tokenize = (text) => {
    const out = []
    const re = /[A-Za-z][A-Za-z0-9]*(?:'[a-z]+)?/g
    let m
    while ((m = re.exec(text)) !== null) out.push({ raw: m[0], stem: stem(m[0].replace(/'.*$/, '')), start: m.index })
    return out
}

/** Are all the words of a phrase (as stems) close together in the tokens, in either order? Returns the first token index, or -1. */
export const phraseAt = (tokens, phraseStems, window = 3) => {
    if (!phraseStems.length) return -1
    const first = phraseStems[0]
    for (let i = 0; i < tokens.length; i += 1) {
        if (!stemEq(tokens[i].stem, first)) continue
        if (phraseStems.length === 1) return i
        // ordered, contiguous within the window
        let at = i; let ok = true
        for (let k = 1; k < phraseStems.length; k += 1) {
            let found = -1
            for (let j = at + 1; j <= at + window && j < tokens.length; j += 1) if (stemEq(tokens[j].stem, phraseStems[k])) { found = j; break }
            if (found < 0) { ok = false; break }
            at = found
        }
        if (ok) return i
    }
    if (phraseStems.length === 2) {
        // either order: "project management" ~ "management of projects"
        const [a, b] = phraseStems
        for (let i = 0; i < tokens.length; i += 1) {
            if (!stemEq(tokens[i].stem, b)) continue
            for (let j = Math.max(0, i - 3); j < i; j += 1) if (stemEq(tokens[j].stem, a)) return j
        }
    }
    return -1
}

export const wordCount = (text) => (String(text).match(/[A-Za-z0-9][A-Za-z0-9'+#.&/-]*/g) || []).length

export const snippetAround = (text, start, end, pad = 56) => {
    const a = Math.max(0, start - pad); const b = Math.min(text.length, end + pad)
    const clean = text.slice(a, b).replace(/\s+/g, ' ').trim()
    return `${a > 0 ? '... ' : ''}${clean}${b < text.length ? ' ...' : ''}`
}

export const titleCase = (s) => String(s).toLowerCase().replace(/(^|[\s(/-])([a-z])/g, (_, a, b) => a + b.toUpperCase())
export const clamp = (n, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, n))
export const round = (n, d = 0) => { const f = 10 ** d; return Math.round(n * f) / f }
