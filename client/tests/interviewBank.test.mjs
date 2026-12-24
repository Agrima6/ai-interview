import test from 'node:test'
import assert from 'node:assert/strict'
import { getBank, BANK_CATEGORIES, bankCompanyIds } from '../src/data/interviewBank/index.js'

test('every banked question has a known category, a year list and at least one https source', () => {
    for (const id of bankCompanyIds) {
        const bank = getBank(id)
        assert.ok(bank.items.length >= 17, id)
        for (const i of bank.items) {
            assert.ok(BANK_CATEGORIES.includes(i.category), `${id}: ${i.category}`)
            assert.ok(Array.isArray(i.years) && i.years.every((y) => y >= 2014 && y <= 2026))
            assert.ok(i.sources.length && i.sources.every((s) => /^https:\/\/www\.geeksforgeeks\.org\//.test(s.url)), `${id}: ${i.text}`)
        }
        assert.equal(new Set(bank.items.map((i) => i.text)).size, bank.items.length, `${id} duplicates`)
    }
    assert.equal(getBank('nonexistent'), null)
})
