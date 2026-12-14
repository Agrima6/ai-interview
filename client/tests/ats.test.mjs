import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze } from '../src/utils/ats/analyze.js'
import { parseResume } from '../src/utils/ats/parseResume.js'
import { parseJob } from '../src/utils/ats/parseJob.js'
import { findAll, stem, stemEq } from '../src/utils/ats/text.js'
import { SAMPLES } from '../src/utils/ats/samples.js'

const NOW = new Date('2026-12-05')
const hits = (text, term) => findAll(text, [term]).map((m) => text.slice(m.start, m.end))
const run = (resumeText, jobText, meta = { fileType: 'pdf', pages: 1 }) => analyze({ resumeText, jobText, meta, now: NOW })
const [backend, mechanical] = SAMPLES

test('a skill is found as a whole word, never inside another', () => {
    assert.deepEqual(hits('Java and JavaScript', 'Java'), ['Java'])
    assert.deepEqual(hits('Python, C, R, Go', 'C'), ['C'])
    assert.deepEqual(hits('C++ and C#', 'C'), [])
    assert.deepEqual(hits('C++ and C#', 'C++'), ['C++'])
    assert.deepEqual(hits('ASP.NET and .NET Core', '.NET'), ['.NET'])
    assert.deepEqual(hits('Node.js, NodeJS and Node', 'Node.js'), ['Node.js'])
    assert.deepEqual(hits('I go to the market. Go, Python', 'Go'), ['Go'])
    assert.deepEqual(hits('CI/CD, CICD, ci cd', 'CI/CD').length, 3)
    assert.equal(findAll('microservice and Microservices', ['Microservices', 'Microservice']).length, 2)
    assert.deepEqual(hits('SQLite is not SQL', 'SQL'), ['SQL'])
})

test('every form of a word lands on one stem', () => {
    for (const set of [['managing', 'managed', 'management', 'manager', 'managers'], ['planning', 'planned', 'plans', 'plan'], ['stakeholder', 'stakeholders'], ['engineering', 'engineers', 'engineer']]) {
        const stems = set.map(stem)
        assert.ok(stems.every((s) => stemEq(s, stems[0])), `${set} -> ${stems}`)
    }
    assert.ok(!stemEq(stem('design'), stem('desire')))
})

test('years of experience are counted from dates, overlaps once, and internships at half', () => {
    const r = parseResume(`Asha Rao
asha@example.com
EXPERIENCE
Engineer, Acme                      Jan 2020 - Dec 2021
- Built things for the team and shipped them to many customers
Developer, Beta                     Jul 2021 - Present
- Built more things for the team and shipped them to customers
Intern, Gamma                       Jun 2019 - Aug 2019
- Learned a lot`, { now: NOW })
    // Jan 2020 .. Dec 2026 is 84 months with the overlap counted once; the 3-month internship counts as 1.5
    assert.equal(r.experience.fullMonths, 84)
    assert.equal(r.experience.internMonths, 3)
    assert.equal(r.experience.years, 7.1)
    assert.equal(r.entries.length, 3)
})

test('education dates are not counted as work', () => {
    const r = parseResume(`Ravi K
ravi@example.com
EDUCATION
B.Tech in Computer Science, XYZ University   2016 - 2020
EXPERIENCE
Software Engineer, Acme   Jan 2021 - Dec 2022
- Wrote code`, { now: NOW })
    assert.equal(r.experience.years, 2)
})

test('date styles are read: month names, numbers, years, Present', () => {
    for (const range of ['Jan 2022 - Present', 'January 2022 to Current', "Jan'22 - Mar'24", '01/2022 - 03/2024', '2022 - 2024']) {
        const r = parseResume(`Name Here\nEXPERIENCE\nAnalyst, Acme  ${range}\n- did work for the company`, { now: NOW })
        assert.equal(r.entries.length, 1, range)
        assert.ok(r.experience.years > 0.4, range)
    }
})

test('headings are found in upper, spaced and "and" forms', () => {
    const r = parseResume('Name Here\nW O R K  E X P E R I E N C E\nAnalyst, Acme Jan 2022 - Mar 2024\nEDUCATION & TRAINING\nB.Tech\nTechnical Skills:\nPython, SQL')
    assert.deepEqual(r.sections.map((s) => s.id), ['header', 'experience', 'education', 'skills'])
})

test('job ads: required, preferred, and boilerplate that must not be read as skills', () => {
    const job = parseJob(`Data Analyst

About us
We are a Python shop that loves Kubernetes and offers free lunch.

Requirements
- SQL and Tableau
Nice to have
- Experience with Airflow`)
    const byName = Object.fromEntries(job.terms.map((t) => [t.name, t.tier]))
    assert.equal(byName.SQL, 'required')
    assert.equal(byName.Tableau, 'required')
    assert.equal(byName.Airflow, 'preferred')
    assert.equal(byName.Python, undefined)
    assert.equal(byName.Kubernetes, undefined)
})

test('job ads: years, freshers and "up to"', () => {
    assert.equal(parseJob('Backend Engineer\nRequirements\n- 5+ years of experience in software development\n- 3 years of Python experience').requiredYears, 5)
    const fresher = parseJob('Trainee\nRequirements\n- Freshers and candidates with up to 2 years of experience can apply')
    assert.equal(fresher.requiredYears, 0)
    assert.equal(parseJob('Engineer\nRequirements\n- 3-5 years of relevant experience').requiredYears, 3)
})

test('implied and related skills earn partial credit, a missing one earns none', () => {
    const resume = 'Name Here\nname@example.com\nSKILLS\nNext.js, TypeScript, MySQL, Terraform'
    const r = run(resume, 'Frontend Developer\nRequirements\n- React\n- JavaScript\n- PostgreSQL\n- Ansible\n- Kafka\n- 2+ years of experience')
    const by = Object.fromEntries(r.keywords.items.map((t) => [t.name, t]))
    assert.equal(by.React.level, 'implied')
    assert.equal(by.JavaScript.level, 'implied')
    assert.equal(by.PostgreSQL.level, 'related')
    assert.equal(by.Ansible.level, 'related')
    assert.equal(by.Kafka.level, 'missing')
    assert.ok(by.React.credit > by.PostgreSQL.credit && by.PostgreSQL.credit > 0)
})

test('a skill shown in a job bullet counts more than one only listed', () => {
    const listed = run('Name Here\nSKILLS\nPython, Docker', 'Engineer\nRequirements\n- Docker')
    const shown = run('Name Here\nEXPERIENCE\nEngineer, Acme Jan 2022 - Mar 2024\n- Deployed 12 services using Docker on a shared cluster', 'Engineer\nRequirements\n- Docker')
    assert.equal(listed.keywords.items[0].level, 'listed')
    assert.equal(shown.keywords.items[0].level, 'demonstrated')
    assert.ok(shown.keywords.score > listed.keywords.score)
})

test('adding a missing keyword never lowers the score', () => {
    const base = backend.resume
    const before = run(base, backend.job)
    const after = run(base.replace('Worked on the checkout flow with the mobile team', 'Built the checkout flow with the mobile team and wrote integration testing suites for system design reviews'), backend.job)
    assert.ok(after.overall >= before.overall, `${before.overall} -> ${after.overall}`)
    assert.ok(after.keywords.score > before.keywords.score)
})

test('the sample pairs score sensibly and are explained', () => {
    const a = run(backend.resume, backend.job)
    assert.ok(a.overall >= 75 && a.overall <= 92, String(a.overall))
    assert.equal(a.checks.find((c) => c.id === 'personal').status, 'pass')
    assert.ok(a.keywords.missing.some((t) => t.name === 'Integration Testing'))
    assert.ok(a.keywords.found.some((t) => t.name === 'Node.js'))
    const b = run(mechanical.resume, mechanical.job)
    assert.ok(b.overall >= 55 && b.overall <= 85, String(b.overall))
    assert.equal(b.checks.find((c) => c.id === 'personal').status, 'warn')
    assert.ok(b.experience.yearsFit === 1)
    assert.ok(a.overall > run(mechanical.resume, backend.job).overall + 20, 'a resume for another field must score far lower')
})

test('a scanned or empty file cannot score well', () => {
    const r = run('Name', backend.job, { fileType: 'pdf', pages: 1, images: true })
    assert.ok(r.overall <= 20)
    assert.equal(r.checks.find((c) => c.id === 'readable').status, 'fail')
})

test('layout problems are reported', () => {
    const r = run(backend.resume, backend.job, { fileType: 'pdf', pages: 3, columns: true, tables: true, headerContact: true })
    for (const id of ['columns', 'objects', 'header']) assert.equal(r.checks.find((c) => c.id === id).status, 'warn', id)
    assert.ok(r.overall < run(backend.resume, backend.job).overall)
})

test('without a job description only the resume itself is scored', () => {
    const r = run(backend.resume, '')
    assert.equal(r.hasJob, false)
    assert.equal(r.match, null)
    assert.equal(r.overall, r.health.score)
})

test('bullets: weak openings get a rewrite, numbers are told from names and years', () => {
    const r = run(`Name Here
EXPERIENCE
Engineer, Acme   Jan 2022 - Mar 2024
- Responsible for on-call rotation and incident reviews for the payments team
- Deployed services to S3 and EC2 in 2023 using ES6 modules and Docker
- Cut build time from 40 minutes to 8 minutes across 12 repositories`, '').bullets.rows
    assert.equal(r.length, 3)
    assert.equal(r[0].weak, true)
    assert.match(r[0].rewrite, /^Owned on-call rotation/)
    assert.equal(r[1].metric, false)
    assert.equal(r[2].metric, true)
    assert.equal(r[2].verb, true)
})

test('a job ad from outside software still yields its own keywords', () => {
    const job = `Marketing Manager

Requirements
- 4+ years of experience in digital marketing
- Experience managing paid campaigns on Google Ads and Meta Ads
- Strong brand strategy and customer acquisition skills
- Experience with HubSpot and Google Analytics`
    const resume = `Meera Iyer
meera@example.com
EXPERIENCE
Digital Marketing Lead, Brightly   Feb 2019 - Present
- Managed Google Ads and Meta Ads campaigns with a Rs 40 lakh budget, lowering cost per lead by 31%
- Built brand strategy for 3 product launches that doubled customer acquisition
SKILLS
HubSpot, Google Analytics, SEO`
    const r = run(resume, job)
    const names = r.keywords.items.map((t) => t.name)
    for (const n of ['Google Ads', 'HubSpot', 'Google Analytics', 'Digital Marketing']) assert.ok(names.includes(n), n)
    assert.ok(r.keywords.score > 75, String(r.keywords.score))
    assert.ok(r.title.score > 75)
})

test('job-ad words like "builds" and the company name are not offered as keywords', () => {
    const job = parseJob(backend.job)
    const names = job.terms.map((t) => t.name.toLowerCase())
    for (const bad of ['builds', 'northwind pay', 'senior', 'engineer']) assert.ok(!names.includes(bad), bad)
})
