import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { CAMPUS_COMPANIES, CAMPUS_SECTORS, COLLEGE_PROGRAMMES, STREAMS, yearsFor, defaultQuestionsFor } from '../src/data/campusCompanies.js'

test('30 companies with unique ids, a logo file, a known sector and fresher-style questions', () => {
    assert.equal(CAMPUS_COMPANIES.length, 30)
    assert.equal(new Set(CAMPUS_COMPANIES.map((c) => c.id)).size, 30)
    for (const c of CAMPUS_COMPANIES) {
        assert.ok(CAMPUS_SECTORS.includes(c.sector), `${c.id} sector`)
        assert.ok(fs.existsSync(new URL(`../public${c.logo}`, import.meta.url)), `${c.id} logo file`)
        assert.ok(c.questions.length >= 6 && c.questions.every((q) => q.text.length > 20 && q.topic), `${c.id} questions`)
        assert.ok(!/years? of experience|previous employer|current company/i.test(c.questions.map((q) => q.text).join(' ')), `${c.id} must not assume work experience`)
    }
})

test('every programme offers the right study years and semesters', () => {
    for (const p of COLLEGE_PROGRAMMES) {
        const years = yearsFor(p.years)
        assert.equal(years.length, p.years, p.value)
        assert.ok(years.every((y) => y.semesters.length === 2))
        assert.equal(years[0].value, 'Final year')
    }
})

test('non-technical programmes never get programming questions', () => {
    const banned = /\b(dsa|oops?|data structure|algorithm|linked list|sql|python|java|c\+\+|compiler|array)\b/i
    for (const p of COLLEGE_PROGRAMMES.filter((x) => x.stream !== 'tech')) {
        assert.ok(STREAMS[p.stream], p.value)
        for (const c of CAMPUS_COMPANIES) {
            const qs = defaultQuestionsFor(p.stream, c)
            assert.ok(qs.length >= 6)
            assert.ok(qs.every((q) => !banned.test(q.text)), `${p.value} / ${c.id}`)
        }
    }
})
