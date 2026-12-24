import * as accenture from './accenture.js'
import * as google from './google.js'

// Real, publicly reported interview questions per company. Companies not listed here have no sourced bank yet.
const RAW = { accenture, google }

export const BANK_CATEGORIES = ['DSA', 'OOP', 'Language', 'DBMS', 'OS', 'Networks', 'System design', 'Projects', 'Behavioural', 'HR', 'Aptitude', 'Other']

export function getBank(companyId) {
    const raw = RAW[companyId]
    if (!raw) return null
    const items = raw.items.map(([text, category, round, years, src], i) => ({
        id: `${companyId}-${i}`, text, category, round, years, sources: src.map((s) => raw.sources[s]),
    }))
    return { sources: raw.sources, items }
}
