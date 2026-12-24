import React, { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Building, Plus, Trash2, Check } from 'lucide-react'
import OrganizationLayout from '../../components/organization/OrganizationLayout'
import { Button, Card, Drawer, EmptyState, SearchInput, useToast } from '../../components/ui'
import { useAuth } from '../../hooks/useAuth.jsx'
import { useOrganizationProfile } from '../../hooks/organization/useOrganizationProfile'
import { createCollegeLabDrive } from '../../api/organization/organizationApi'
import { CAMPUS_COMPANIES, CAMPUS_SECTORS, COLLEGE_YEARS, COLLEGE_BRANCHES } from '../../data/campusCompanies'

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
    const [year, setYear] = useState('Final year')
    const [semester, setSemester] = useState('7')
    const [branch, setBranch] = useState(COLLEGE_BRANCHES[0])
    const [language, setLanguage] = useState('en')
    const [passingScore, setPassingScore] = useState(60)
    const [questions, setQuestions] = useState(() => company.questions.map((q) => ({ ...q })))
    const [emails, setEmails] = useState(() => studentChoices.slice(0, 1))
    const [typed, setTyped] = useState('')
    const [busy, setBusy] = useState(false)
    const yearDef = COLLEGE_YEARS.find((y) => y.value === year)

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
            await createCollegeLabDrive({ company: company.name, role: company.role, year, semester, branch, language, passingScore, questions, emails })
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
                        <label className={labelCls}>Year of study
                            <select className={fieldCls} value={year} onChange={(e) => { setYear(e.target.value); setSemester(String(COLLEGE_YEARS.find((y) => y.value === e.target.value).semesters[0])) }}>
                                {COLLEGE_YEARS.map((y) => <option key={y.value} value={y.value}>{y.label}</option>)}
                            </select></label>
                        <label className={labelCls}>Semester
                            <select className={fieldCls} value={semester} onChange={(e) => setSemester(e.target.value)}>{yearDef.semesters.map((s) => <option key={s} value={s}>Semester {s}</option>)}</select></label>
                        <label className={`${labelCls} col-span-2`}>Branch / programme
                            <select className={fieldCls} value={branch} onChange={(e) => setBranch(e.target.value)}>{COLLEGE_BRANCHES.map((b) => <option key={b}>{b}</option>)}</select></label>
                        <label className={labelCls}>Interview language
                            <select className={fieldCls} value={language} onChange={(e) => setLanguage(e.target.value)}><option value='en'>English</option><option value='hi'>Hindi</option><option value='hinglish'>Hinglish</option></select></label>
                        <label className={labelCls}>Passing score (%)
                            <input type='number' min={1} max={100} className={fieldCls} value={passingScore} onChange={(e) => setPassingScore(e.target.value)} /></label>
                    </div>
                    <p className='mt-2 text-[12px] text-text-secondary'>Freshers only: questions are about coursework, projects and fundamentals, never work experience.</p>
                </section>

                <section>
                    <h3 className='text-[11.5px] font-bold uppercase tracking-wider text-text-secondary mb-2'>2 · Interview questions (editable)</h3>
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
                    <Button variant='secondary' size='sm' className='mt-2.5' disabled={questions.length >= 20} onClick={() => setQuestions((l) => [...l, { text: '', topic: 'Custom', timeLimit: 120, followUps: 1 }])}><Plus size={14} /> Add question</Button>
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
