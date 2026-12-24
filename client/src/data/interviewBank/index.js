import * as accenture from './accenture.js'
import * as google from './google.js'
import * as microsoft from './microsoft.js'
import * as flipkart from './flipkart.js'
import * as amazon from './amazon.js'
import * as tcs from './tcs.js'
import * as infosys from './infosys.js'
import * as wipro from './wipro.js'
import * as cognizant from './cognizant.js'
import * as capgemini from './capgemini.js'

// Real, publicly reported interview questions per company. Companies not listed here have no sourced bank yet.
const RAW = { accenture, google, microsoft, flipkart, amazon, tcs, infosys, wipro, cognizant, capgemini }

export const BANK_CATEGORIES = ['DSA', 'OOP', 'Language', 'DBMS', 'OS', 'Networks', 'System design', 'Projects', 'Behavioural', 'HR', 'Aptitude', 'Other']

// Categories that only make sense for technical programmes. A BBA / law / commerce student never sees these.
export const TECHNICAL_CATEGORIES = ['DSA', 'OOP', 'Language', 'DBMS', 'OS', 'Networks', 'System design']

export const bankCompanyIds = Object.keys(RAW)

export function getBank(companyId) {
    const raw = RAW[companyId]
    if (!raw) return null
    const items = raw.items.map(([text, category, round, years, src], i) => ({
        id: `${companyId}-${i}`, text, category, round, years, sources: src.map((s) => raw.sources[s]),
    }))
    return { sources: raw.sources, items }
}
