import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { CAMPUS_COMPANIES, CAMPUS_SECTORS, COLLEGE_YEARS } from '../src/data/campusCompanies.js'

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

test('every study year offers semesters', () => {
    assert.ok(COLLEGE_YEARS.every((y) => y.semesters.length >= 2))
})
