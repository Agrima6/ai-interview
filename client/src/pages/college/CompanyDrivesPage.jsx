import React, { useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Building, Plus, Trash2, Check, Wand2, Upload, Download, ExternalLink, BookOpen } from 'lucide-react'
import OrganizationLayout from '../../components/organization/OrganizationLayout'
import { Button, Card, Drawer, EmptyState, SearchInput, useToast } from '../../components/ui'
import AiQuestionDraftModal from '../../components/organization/AiQuestionDraftModal'
import { parseCsv, downloadCsv } from '../../utils/candidateCsv'
import { useAuth } from '../../hooks/useAuth.jsx'
import { useOrganizationProfile } from '../../hooks/organization/useOrganizationProfile'
import { createCollegeLabDrive } from '../../api/organization/organizationApi'
import { getBank, BANK_CATEGORIES, TECHNICAL_CATEGORIES, bankCompanyIds } from '../../data/interviewBank'
import { CAMPUS_COMPANIES, CAMPUS_SECTORS, COLLEGE_PROGRAMMES, yearsFor, roleForStream, defaultQuestionsFor, STREAMS } from '../../data/campusCompanies'

const fieldCls = 'mt-1 w-full h-10 px-3 rounded-lg border border-line bg-card text-[13.5px] text-ink focus:outline-none focus:border-accent'
const labelCls = 'block text-[12.5px] font-semibold text-ink'

function CompanyLogo({ company, size = 44 }) {
    const [broken, setBroken] = useState(false)
    return (
        <span className='shrink-0 rounded-xl border border-line bg-white flex items-center justify-center overflow-hidden' style={{ width: size, height: size }}>
            {broken ? <span className='font-display font-bold text-accent'>{company.name[0]}</span>
                : <img src={company.logo} alt='' width={size - 16} height={size - 16} loading='lazy' onError={() => setBroken(true)} style={{ width: size - 16, height: size - 16, objectFit: 'contain' }} />}
        </span>
    )
}

function SetupDrawer({ company, onClose, studentChoices }) {
    const navigate = useNavigate()
    const toast = useToast()
    const [programme, setProgramme] = useState(COLLEGE_PROGRAMMES[0].value)
    const programmeDef = COLLEGE_PROGRAMMES.find((x) => x.value === programme)
    const stream = programmeDef.stream
    const yearOptions = yearsFor(programmeDef.years)
    const [year, setYear] = useState(yearOptions[0].value)
    const [semester, setSemester] = useState(String(yearOptions[0].semesters[0]))
    const branch = programme
    const [language, setLanguage] = useState('en')
    const [passingScore, setPassingScore] = useState(60)
    const bank = useMemo(() => getBank(company.id), [company.id])
    // A company with a sourced bank starts with an empty list (the professor picks from the real questions); the others keep the practice set.
    const [questions, setQuestions] = useState(() => (getBank(company.id) ? [] : defaultQuestionsFor('tech', company)))
    const [bankCat, setBankCat] = useState('All')
    const [bankYear, setBankYear] = useState('All')
    const [bankQuery, setBankQuery] = useState('')
    const inList = (text) => questions.some((q) => q.text.trim() === text)
    const toggleBank = (item) => setQuestions((list) => (list.some((q) => q.text.trim() === item.text)
        ? list.filter((q) => q.text.trim() !== item.text)
        : list.length >= 20 ? list : [...list.filter((q) => q.text.trim()), { text: item.text, topic: item.category, timeLimit: item.category === 'DSA' || item.category === 'System design' ? 240 : 120, followUps: 1 }]))
    const changeProgramme = (value) => {
        const def = COLLEGE_PROGRAMMES.find((x) => x.value === value)
        const opts = yearsFor(def.years)
        setProgramme(value); setYear(opts[0].value); setSemester(String(opts[0].semesters[0])); setBankCat('All')
        // New programme, new question set: technical programmes use the company's bank / practice set, others get management / law / finance questions.
        setQuestions(def.stream === 'tech' ? (getBank(company.id) ? [] : defaultQuestionsFor('tech', company)) : defaultQuestionsFor(def.stream, company))
    }
    const allowedCats = stream === 'tech' ? BANK_CATEGORIES : BANK_CATEGORIES.filter((c) => !TECHNICAL_CATEGORIES.includes(c))
    const bankYears = useMemo(() => [...new Set((bank?.items || []).flatMap((i) => i.years))].sort((a, b) => b - a), [bank])
    const bankRows = useMemo(() => (bank?.items || []).filter((i) => allowedCats.includes(i.category) && (bankCat === 'All' || i.category === bankCat) && (bankYear === 'All' || i.years.includes(Number(bankYear))) && (!bankQuery.trim() || i.text.toLowerCase().includes(bankQuery.trim().toLowerCase()))), [bank, bankCat, bankYear, bankQuery, stream])
    const [emails, setEmails] = useState(() => studentChoices.slice(0, 1))
    const [typed, setTyped] = useState('')
    const [busy, setBusy] = useState(false)
    const [aiOpen, setAiOpen] = useState(false)
    const fileRef = useRef(null)
    const appendQuestions = (items) => setQuestions((list) => [...list.filter((q) => q.text.trim()), ...items.map((d) => ({ text: d.text, topic: d.topic || 'General', timeLimit: 120, followUps: 1 }))].slice(0, 20))
    const onCsv = (e) => {
        const file = e.target.files?.[0]; e.target.value = ''
        if (!file) return
        const reader = new FileReader()
        reader.onload = () => {
            const { headers, records } = parseCsv(String(reader.result))
            const col = (names) => headers.find((h) => names.includes(h.toLowerCase().replace(/[^a-z]/g, '')))
            const qCol = col(['question', 'questions', 'text', 'questiontext']), tCol = col(['topic', 'category', 'skill'])
            const items = qCol ? records.filter((r) => r[qCol]).map((r) => ({ text: r[qCol].slice(0, 600), topic: (tCol && r[tCol]) || 'General' })) : []
            if (!items.length) { toast.error('No questions found. The file needs a "question" column (and an optional "topic" column).'); return }
            appendQuestions(items); toast.success(`${items.length} question${items.length === 1 ? '' : 's'} imported.`)
        }
        reader.readAsText(file)
    }
    const yearDef = yearOptions.find((y) => y.value === year) || yearOptions[0]

    const addEmail = (value) => {
        const e = String(value || '').trim().toLowerCase()
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) { toast.error('Enter a valid student email.'); return }
        setEmails((list) => (list.includes(e) ? list : [...list, e])); setTyped('')
    }
    const patchQuestion = (i, patch) => setQuestions((list) => list.map((q, idx) => (idx === i ? { ...q, ...patch } : q)))

    const submit = async () => {
        if (busy) return
        setBusy(true)
        try {
            await createCollegeLabDrive({ company: company.name, role: roleForStream(stream, company), year, semester, branch, language, passingScore, questions, emails })
            toast.success(`${company.name} drive created. Switch to Student to take it.`)
            onClose(); navigate('/college/drives')
        } catch (err) { toast.error(err.message || 'Could not create the drive.') } finally { setBusy(false) }
    }

    return (
        <Drawer open onClose={onClose} widthClassName='max-w-xl' title={`${company.name} campus drive`}
            footer={<div className='flex items-center justify-between gap-2'>
                <span className='text-[12.5px] text-text-secondary'>{questions.filter((q) => q.text.trim()).length} questions · {emails.length} student{emails.length === 1 ? '' : 's'}</span>
                <div className='flex gap-2'><Button variant='secondary' size='sm' onClick={onClose}>Cancel</Button><Button size='sm' disabled={busy || !emails.length} onClick={submit}>{busy ? 'Creating…' : 'Create drive'}</Button></div>
            </div>}>
            <div className='space-y-6'>
                <div className='flex items-center gap-3'><CompanyLogo company={company} size={52} /><div><p className='font-semibold text-ink'>{company.role}</p><p className='text-[12.5px] text-text-secondary'>{company.focus}</p></div></div>

                <section>
                    <h3 className='text-[11.5px] font-bold uppercase tracking-wider text-text-secondary mb-2'>1 · Who is it for</h3>
                    <div className='grid grid-cols-2 gap-3'>
                        <label className={`${labelCls} col-span-2`}>Programme
                            <select className={fieldCls} value={programme} onChange={(e) => changeProgramme(e.target.value)}>
                                {[...new Set(COLLEGE_PROGRAMMES.map((x) => x.group))].map((g) => <optgroup key={g} label={g}>{COLLEGE_PROGRAMMES.filter((x) => x.group === g).map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}</optgroup>)}
                            </select></label>
                        <label className={labelCls}>Year of study
                            <select className={fieldCls} value={year} onChange={(e) => { setYear(e.target.value); setSemester(String(yearOptions.find((y) => y.value === e.target.value).semesters[0])) }}>
                                {yearOptions.map((y) => <option key={y.value} value={y.value}>{y.label}</option>)}
                            </select></label>
                        <label className={labelCls}>Semester
                            <select className={fieldCls} value={semester} onChange={(e) => setSemester(e.target.value)}>{yearDef.semesters.map((s) => <option key={s} value={s}>Semester {s}</option>)}</select></label>
                        <label className={labelCls}>Interview language
                            <select className={fieldCls} value={language} onChange={(e) => setLanguage(e.target.value)}><option value='en'>English</option><option value='hi'>Hindi</option><option value='hinglish'>Hinglish</option></select></label>
                        <label className={labelCls}>Passing score (%)
                            <input type='number' min={1} max={100} className={fieldCls} value={passingScore} onChange={(e) => setPassingScore(e.target.value)} /></label>
                    </div>
                    <p className='mt-2 text-[12px] text-text-secondary'>Freshers only. {stream === 'tech' ? 'Technical questions are for engineering and computing programmes.' : `${STREAMS[stream].label} programmes get ${STREAMS[stream].label.toLowerCase()} questions, never DSA or OOPS.`}</p>
                </section>

                <section>
                    <h3 className='text-[11.5px] font-bold uppercase tracking-wider text-text-secondary mb-2'>2 · Interview questions (editable)</h3>
                    {bank && (stream === 'tech' || bank.items.some((i) => allowedCats.includes(i.category))) ? (
                        <div className='rounded-xl border border-line bg-bg p-3 mb-3'>
                            <p className='flex items-center gap-1.5 text-[13px] font-semibold text-ink'><BookOpen size={14} /> {company.name} question bank · {bank.items.length} questions reported by real candidates</p>
                            <p className='text-[12px] text-text-secondary mt-0.5'>Taken from {bank.sources.length} public interview write-ups ({bankYears.length ? `${bankYears[bankYears.length - 1]}–${bankYears[0]}` : 'undated'}). Self-reported, lightly cleaned. Tick the ones this drive should ask.</p>
                            <div className='flex flex-wrap gap-1.5 mt-2.5'>
                                {['All', ...allowedCats.filter((c) => bank.items.some((i) => i.category === c))].map((c) => (
                                    <button key={c} type='button' aria-pressed={bankCat === c} onClick={() => setBankCat(c)} className={`px-2.5 min-h-[28px] rounded-full text-[12px] font-semibold border ${bankCat === c ? 'bg-ink text-white border-ink' : 'bg-card text-text-secondary border-line hover:border-accent'}`}>{c}</button>
                                ))}
                            </div>
                            <div className='flex gap-2 mt-2'>
                                <input aria-label='Search the bank' placeholder='Search questions…' value={bankQuery} onChange={(e) => setBankQuery(e.target.value)} className={`${fieldCls} mt-0 flex-1 h-9`} />
                                <select aria-label='Year' value={bankYear} onChange={(e) => setBankYear(e.target.value)} className={`${fieldCls} mt-0 w-28 h-9`}><option value='All'>Any year</option>{bankYears.map((y) => <option key={y}>{y}</option>)}</select>
                            </div>
                            <ul className='mt-2 max-h-72 overflow-y-auto space-y-1.5 pr-1'>
                                {bankRows.map((i) => {
                                    const on = inList(i.text)
                                    return (
                                        <li key={i.id} className={`flex gap-2.5 items-start rounded-lg border p-2.5 ${on ? 'border-accent bg-accent/5' : 'border-line bg-card'}`}>
                                            <input type='checkbox' checked={on} onChange={() => toggleBank(i)} aria-label={`Use: ${i.text}`} className='mt-1 accent-[var(--color-accent,#C8161D)]' />
                                            <div className='min-w-0 flex-1'>
                                                <p className='text-[13px] text-ink'>{i.text}</p>
                                                <p className='mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-text-secondary'>
                                                    <span className='font-semibold'>{i.category}</span><span>· {i.round}</span>
                                                    <span>· {i.years.length ? i.years.join(', ') : 'year not stated'}</span>
                                                    {i.sources.slice(0, 2).map((s, k) => <a key={k} href={s.url} target='_blank' rel='noreferrer' title={s.label} className='inline-flex items-center gap-0.5 text-accent hover:underline'>source{i.sources.length > 1 ? ` ${k + 1}` : ''} <ExternalLink size={10} /></a>)}
                                                </p>
                                            </div>
                                        </li>
                                    )
                                })}
                                {bankRows.length === 0 && <li className='text-[12.5px] text-text-secondary py-3 text-center'>No question matches.</li>}
                            </ul>
                        </div>
                    ) : (
                        <p className='mb-3 rounded-xl border border-line bg-bg px-3 py-2 text-[12px] text-text-secondary'>{stream !== 'tech' ? `These ${STREAMS[stream].label.toLowerCase()} questions are written for this programme. Edit, add, or use AI / CSV.` : `A sourced question bank for ${company.name} is still being collected. These are curated fresher practice questions in its style; edit, add, or use AI / CSV.`}</p>
                    )}
                    <ol className='space-y-2.5'>
                        {questions.map((q, i) => (
                            <li key={i} className='rounded-xl border border-line bg-card p-3'>
                                <div className='flex items-center gap-2 mb-1.5'>
                                    <span className='w-5 h-5 rounded-full bg-accent/10 text-accent text-[11px] font-bold flex items-center justify-center'>{i + 1}</span>
                                    <input aria-label={`Topic ${i + 1}`} value={q.topic} maxLength={60} onChange={(e) => patchQuestion(i, { topic: e.target.value })} className='flex-1 h-7 px-2 rounded-md border border-transparent hover:border-line focus:border-accent text-[12px] font-semibold text-text-secondary bg-transparent focus:outline-none' />
                                    <button type='button' aria-label={`Remove question ${i + 1}`} onClick={() => setQuestions((l) => l.filter((_, idx) => idx !== i))} className='p-1.5 rounded-md text-text-secondary hover:text-red-600 hover:bg-red-50'><Trash2 size={14} /></button>
                                </div>
                                <textarea aria-label={`Question ${i + 1}`} value={q.text} rows={2} maxLength={600} onChange={(e) => patchQuestion(i, { text: e.target.value })} className='w-full px-2.5 py-2 rounded-lg border border-line bg-bg text-[13.5px] focus:outline-none focus:border-accent resize-y' />
                            </li>
                        ))}
                    </ol>
                    <div className='flex flex-wrap gap-2 mt-2.5'>
                        <Button variant='secondary' size='sm' disabled={questions.length >= 20} onClick={() => setQuestions((l) => [...l, { text: '', topic: 'Custom', timeLimit: 120, followUps: 1 }])}><Plus size={14} /> Add question</Button>
                        <Button variant='secondary' size='sm' onClick={() => setAiOpen(true)}><Wand2 size={14} /> Write with AI</Button>
                        <Button variant='secondary' size='sm' onClick={() => fileRef.current?.click()}><Upload size={14} /> Upload CSV</Button>
                        <Button variant='secondary' size='sm' onClick={() => downloadCsv('questions-sample.csv', ['question', 'topic'], [{ question: 'Explain the difference between a stack and a queue.', topic: 'Data structures' }, { question: 'Describe your final-year project and your role in it.', topic: 'Projects' }])}><Download size={14} /> Sample CSV</Button>
                        <input ref={fileRef} type='file' accept='.csv,text/csv' className='hidden' onChange={onCsv} aria-label='Upload questions CSV' />
                    </div>
                    <AiQuestionDraftModal open={aiOpen} onClose={() => setAiOpen(false)} topics={[...new Set(questions.map((q) => q.topic).filter(Boolean))]} onAdd={appendQuestions} />
                </section>

                <section>
                    <h3 className='text-[11.5px] font-bold uppercase tracking-wider text-text-secondary mb-2'>3 · Students</h3>
                    <div className='flex gap-2'>
                        <input list='lab-students' value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addEmail(typed))} placeholder='Pick or type a student email' aria-label='Student email' className={`${fieldCls} mt-0 flex-1`} />
                        <datalist id='lab-students'>{studentChoices.map((e) => <option key={e} value={e} />)}</datalist>
                        <Button variant='secondary' size='sm' onClick={() => addEmail(typed)}>Add</Button>
                    </div>
                    <div className='flex flex-wrap gap-1.5 mt-2.5'>
                        {emails.map((e) => (
                            <span key={e} className='inline-flex items-center gap-1.5 pl-2.5 pr-1 py-1 rounded-full bg-accent/10 text-accent text-[12.5px] font-medium'><Check size={12} />{e}
                                <button type='button' aria-label={`Remove ${e}`} onClick={() => setEmails((l) => l.filter((x) => x !== e))} className='w-5 h-5 rounded-full hover:bg-accent/15'>×</button></span>
                        ))}
                    </div>
                    <p className='mt-2 text-[12px] text-text-secondary'>In the College Lab a student sees the drive when signed in with that email. Use the lab login's email to take it yourself.</p>
                </section>
            </div>
        </Drawer>
    )
}

export default function CompanyDrivesPage() {
    const { user } = useAuth()
    const { data: profile } = useOrganizationProfile()
    const [search, setSearch] = useState('')
    const [sector, setSector] = useState('All')
    const [chosen, setChosen] = useState(null)
    const rows = useMemo(() => CAMPUS_COMPANIES
        .filter((c) => sector === 'All' || c.sector === sector)
        .filter((c) => !search.trim() || `${c.name} ${c.role} ${c.sector}`.toLowerCase().includes(search.trim().toLowerCase())), [search, sector])
    const choices = [user?.email].filter(Boolean).map((e) => e.toLowerCase())

    return (
        <OrganizationLayout title='Company Drives' description='Pick a recruiter, adjust its question set, choose the students and the AI interviewer runs it.'>
            {profile && !profile.isTestLab ? (
                <Card><EmptyState icon={Building} title='Available in the College Lab' description='Company drives are enabled only for the College Lab workspace.' /></Card>
            ) : (<>
                <div className='flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4'>
                    <div className='flex gap-1.5 flex-wrap' role='group' aria-label='Sector'>
                        {['All', ...CAMPUS_SECTORS].map((s) => (
                            <button key={s} type='button' aria-pressed={sector === s} onClick={() => setSector(s)} className={`min-h-[34px] px-3 rounded-full text-[12.5px] font-semibold border transition-colors ${sector === s ? 'bg-ink text-white border-ink' : 'bg-card text-text-secondary border-line hover:border-accent'}`}>{s}</button>
                        ))}
                    </div>
                    <div className='w-full sm:w-72'><SearchInput placeholder='Search 30 companies…' value={search} onChange={setSearch} /></div>
                </div>
                {rows.length === 0 ? <Card><EmptyState icon={Building} title='No company matches' description='Try another name or sector.' /></Card> : (
                    <div className='grid gap-3 sm:grid-cols-2 xl:grid-cols-3'>
                        {rows.map((c) => (
                            <button key={c.id} type='button' onClick={() => setChosen(c)} className='text-left rounded-2xl border border-line bg-card p-4 hover:border-accent hover:shadow-md transition focus-visible:outline-2 focus-visible:outline-accent'>
                                <div className='flex items-center gap-3'>
                                    <CompanyLogo company={c} />
                                    <div className='min-w-0'><p className='font-semibold text-ink truncate'>{c.name}</p><p className='text-[12px] text-text-secondary truncate'>{c.sector}</p></div>
                                </div>
                                <p className='mt-3 text-[13px] font-medium text-ink'>{c.role}</p>
                                <p className='mt-0.5 text-[12.5px] text-text-secondary line-clamp-2'>{c.focus}</p>
                                <p className='mt-3 text-[12px] font-semibold text-accent'>{c.questions.length} questions · Set up drive →</p>
                            </button>
                        ))}
                    </div>
                )}
                {chosen && <SetupDrawer key={chosen.id} company={chosen} onClose={() => setChosen(null)} studentChoices={choices} />}
            </>)}
        </OrganizationLayout>
    )
}
