import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, GraduationCap, CalendarClock, ArrowRight, Building, ShieldAlert, Hourglass } from 'lucide-react'
import OrganizationLayout from '../../components/organization/OrganizationLayout'
import CreateExamModal from '../../components/college/CreateExamModal'
import { ExamStatusBadge, ResultBadge } from '../../components/college/ExamStatusBadge'
import { Card, Button, Skeleton, EmptyState, useToast } from '../../components/ui'
import { listInterviewDrives } from '../../api/organization/organizationApi'
import { useOrganizationProfile } from '../../hooks/organization/useOrganizationProfile'
import { useAuth } from '../../hooks/useAuth.jsx'
import { CAMPUS_COMPANIES } from '../../data/campusCompanies'
import { overallStats, examStats, studentsOf, passMarkOf, resultOf, hasResult } from '../../utils/collegeStats'

const fmt = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '-')
const companyOf = (title = '') => CAMPUS_COMPANIES.find((c) => title.includes(`(${c.name} campus drive)`))

function Logo({ company, size = 40 }) {
    const [broken, setBroken] = useState(false)
    return (
        <span className='shrink-0 rounded-xl border border-line bg-white flex items-center justify-center overflow-hidden' style={{ width: size, height: size }}>
            {company && !broken ? <img src={company.logo} alt='' loading='lazy' onError={() => setBroken(true)} style={{ width: size - 16, height: size - 16, objectFit: 'contain' }} /> : <GraduationCap size={size / 2.2} className='text-accent' />}
        </span>
    )
}

const Kpi = ({ label, value, hint, onClick }) => (
    <button type='button' onClick={onClick} disabled={!onClick} className='text-left px-5 py-4 disabled:cursor-default hover:bg-black/[0.015] transition-colors'>
        <p className='text-[12px] font-medium uppercase tracking-wide text-text-secondary'>{label}</p>
        <p className='mt-1 font-display text-[28px] leading-none font-bold text-ink tabular-nums'>{value}</p>
        {hint && <p className='mt-1.5 text-[12px] text-text-secondary'>{hint}</p>}
    </button>
)

function CollegeDashboard() {
    const navigate = useNavigate()
    const toast = useToast()
    const { user } = useAuth()
    const { data: profile } = useOrganizationProfile()
    const [drives, setDrives] = useState([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [createOpen, setCreateOpen] = useState(false)

    const load = useCallback(async () => {
        setLoading(true); setError('')
        try { setDrives((await listInterviewDrives({ pageSize: 100 })).items) } catch (err) { setError(err.message || 'Could not load your drives.') } finally { setLoading(false) }
    }, [])
    useEffect(() => { load() }, [load])

    const isLab = Boolean(profile?.isTestLab)
    const totals = useMemo(() => overallStats(drives), [drives])
    const open = useMemo(() => drives.filter((d) => d.status === 'ACTIVE').slice(0, 6), [drives])
    const all = useMemo(() => drives.flatMap((d) => studentsOf(d).map((s) => ({ s, exam: d, result: resultOf(s, passMarkOf(d)) }))), [drives])
    const recent = useMemo(() => all.filter((r) => hasResult(r.s)).sort((a, b) => new Date(b.s.attemptedDate || 0) - new Date(a.s.attemptedDate || 0)).slice(0, 6), [all])
    const bands = useMemo(() => {
        const scored = all.filter((r) => hasResult(r.s)).map((r) => Number(r.s.aiScore) || 0)
        const edges = [[0, 40, 'Below 40'], [40, 60, '40 to 59'], [60, 80, '60 to 79'], [80, 101, '80 and above']]
        const counts = edges.map(([lo, hi, label]) => ({ label, n: scored.filter((x) => x >= lo && x < hi).length }))
        return { counts, max: Math.max(1, ...counts.map((c) => c.n)), total: scored.length }
    }, [all])
    const byProgramme = useMemo(() => {
        const m = new Map()
        for (const { s } of all) { const k = s.branch || 'Not specified'; m.set(k, (m.get(k) || 0) + 1) }
        return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5)
    }, [all])
    const flagged = all.filter((r) => (r.s.malpracticeFlags || 0) > 0).length
    const pending = all.filter((r) => r.result === 'PENDING').length
    const hour = new Date().getHours()
    const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
    const firstName = String(user?.displayName || user?.name || '').split(' ')[0]

    return (
        <OrganizationLayout title='Dashboard' description='Placement drives and how your students are doing.'
            action={<Button onClick={() => setCreateOpen(true)}><Plus size={16} /> Create exam</Button>}>
            {error ? (
                <Card className='p-10 text-center space-y-3'><p className='text-[14px] text-red-600'>{error}</p><Button variant='secondary' onClick={load}>Try again</Button></Card>
            ) : loading ? (
                <div className='space-y-4'><Skeleton className='h-[120px]' /><Skeleton className='h-[88px]' /><div className='grid lg:grid-cols-3 gap-4'><Skeleton className='h-[300px] lg:col-span-2' /><Skeleton className='h-[300px]' /></div></div>
            ) : (
                <div className='space-y-5'>
                    <section className='relative overflow-hidden rounded-2xl border border-line bg-card p-6 sm:p-7'>
                        <div aria-hidden className='absolute inset-y-0 right-0 w-1/2 opacity-[0.07] bg-[radial-gradient(circle_at_80%_20%,var(--color-accent,#C8161D),transparent_60%)]' />
                        <div className='relative flex flex-col lg:flex-row lg:items-center justify-between gap-5'>
                            <div>
                                <p className='text-[12px] font-semibold uppercase tracking-wider text-accent'>{profile?.name || 'Placement cell'}</p>
                                <h2 className='mt-1 font-display text-[24px] sm:text-[28px] font-bold text-ink'>{greeting}{firstName ? `, ${firstName}` : ''}.</h2>
                                <p className='mt-1.5 text-[14px] text-text-secondary max-w-xl'>{totals.activeExams ? `${totals.activeExams} drive${totals.activeExams === 1 ? ' is' : 's are'} open and ${pending} student${pending === 1 ? ' is' : 's are'} still to finish.` : 'No drive is open right now. Start one and your students can practise tomorrow.'}</p>
                            </div>
                            <div className='flex flex-wrap gap-2.5'>
                                {isLab && <Button onClick={() => navigate('/college/company-drives')}><Building size={16} /> Start a company drive</Button>}
                                <Button variant='secondary' onClick={() => navigate('/college/candidates')}>View students</Button>
                            </div>
                        </div>
                    </section>

                    <section className='rounded-2xl border border-line bg-card grid grid-cols-2 lg:grid-cols-5 divide-x divide-y lg:divide-y-0 divide-line overflow-hidden'>
                        <Kpi label='Open drives' value={totals.activeExams} hint={`${totals.exams} in total`} onClick={() => navigate('/college/drives')} />
                        <Kpi label='Students' value={totals.enrolled} hint='across all drives' onClick={() => navigate('/college/candidates')} />
                        <Kpi label='Interviews done' value={totals.completed} hint={pending ? `${pending} pending` : 'none pending'} />
                        <Kpi label='Average score' value={totals.avgScore ?? '-'} hint={totals.avgScore == null ? 'no results yet' : 'out of 100'} />
                        <Kpi label='Pass rate' value={totals.passRate == null ? '-' : `${totals.passRate}%`} hint={totals.passRate == null ? 'no results yet' : 'of finished interviews'} onClick={() => navigate('/college/reports')} />
                    </section>

                    <div className='grid lg:grid-cols-3 gap-5'>
                        <Card className='lg:col-span-2 overflow-hidden'>
                            <div className='flex items-center justify-between px-5 py-4 border-b border-line'>
                                <h2 className='text-[15px] font-semibold text-ink'>Open drives</h2>
                                <button type='button' onClick={() => navigate('/college/drives')} className='inline-flex items-center gap-1 text-[13px] text-accent font-medium hover:underline min-h-[36px]'>All drives <ArrowRight size={14} /></button>
                            </div>
                            {open.length === 0 ? (
                                <EmptyState icon={CalendarClock} title='No open drives' description={isLab ? 'Pick a company, choose the programme and questions, and add your students.' : 'Create an exam, add your students, and they are invited by email.'}
                                    actionLabel={isLab ? 'Start a company drive' : 'Create exam'} onAction={() => (isLab ? navigate('/college/company-drives') : setCreateOpen(true))} className='py-10' />
                            ) : (
                                <ul>
                                    {open.map((d) => {
                                        const st = examStats(d), co = companyOf(d.title), pct = st.enrolled ? Math.round((st.completed / st.enrolled) * 100) : 0
                                        return (
                                            <li key={d._id || d.id}>
                                                <button type='button' onClick={() => navigate(`/college/drives/${d._id || d.id}`)} className='w-full text-left px-5 py-3.5 border-b border-line last:border-0 hover:bg-black/[0.02] flex items-center gap-3.5'>
                                                    <Logo company={co} />
                                                    <span className='min-w-0 flex-1'>
                                                        <span className='block font-medium text-ink truncate'>{co ? `${co.name} campus drive` : d.title}</span>
                                                        <span className='block text-[12.5px] text-text-secondary truncate'>{d.department} · {d.experienceLevel} · closes {fmt(d.expiryDate)}</span>
                                                        <span className='mt-1.5 flex items-center gap-2'><span className='h-1.5 flex-1 rounded-full bg-black/[0.06] overflow-hidden'><span className='block h-full rounded-full bg-accent' style={{ width: `${pct}%` }} /></span><span className='text-[11.5px] tabular-nums text-text-secondary'>{st.completed}/{st.enrolled}</span></span>
                                                    </span>
                                                    <ExamStatusBadge status={d.status} />
                                                </button>
                                            </li>
                                        )
                                    })}
                                </ul>
                            )}
                        </Card>

                        <div className='space-y-5'>
                            <Card className='p-5'>
                                <h2 className='text-[15px] font-semibold text-ink'>Score distribution</h2>
                                {bands.total === 0 ? <p className='mt-3 text-[13px] text-text-secondary'>Appears once students finish their interviews.</p> : (
                                    <ul className='mt-3 space-y-2.5'>
                                        {bands.counts.map((b) => (
                                            <li key={b.label} className='flex items-center gap-3 text-[12.5px]'>
                                                <span className='w-24 text-text-secondary'>{b.label}</span>
                                                <span className='flex-1 h-2 rounded-full bg-black/[0.06] overflow-hidden'><span className='block h-full rounded-full bg-accent' style={{ width: `${(b.n / bands.max) * 100}%` }} /></span>
                                                <span className='w-6 text-right tabular-nums text-ink'>{b.n}</span>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </Card>
                            <Card className='p-5'>
                                <h2 className='text-[15px] font-semibold text-ink'>By programme</h2>
                                {byProgramme.length === 0 ? <p className='mt-3 text-[13px] text-text-secondary'>No students yet.</p> : (
                                    <ul className='mt-3 space-y-2'>{byProgramme.map(([name, n]) => <li key={name} className='flex items-center justify-between gap-3 text-[13px]'><span className='truncate text-ink'>{name}</span><span className='tabular-nums text-text-secondary'>{n}</span></li>)}</ul>
                                )}
                            </Card>
                            <Card className='p-5'>
                                <h2 className='text-[15px] font-semibold text-ink'>Needs attention</h2>
                                <ul className='mt-3 space-y-2 text-[13px]'>
                                    <li className='flex items-center gap-2 text-text-secondary'><Hourglass size={15} /> <span><b className='text-ink tabular-nums'>{pending}</b> waiting to finish or be evaluated</span></li>
                                    <li className='flex items-center gap-2 text-text-secondary'><ShieldAlert size={15} /> <span><b className='text-ink tabular-nums'>{flagged}</b> with proctoring flags</span></li>
                                </ul>
                            </Card>
                        </div>
                    </div>

                    <Card className='overflow-hidden'>
                        <div className='px-5 py-4 border-b border-line'><h2 className='text-[15px] font-semibold text-ink'>Recent results</h2></div>
                        {recent.length === 0 ? <p className='p-8 text-center text-[13.5px] text-text-secondary'>Results appear here as students finish their interviews.</p> : (
                            <ul className='grid sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-line'>
                                {[recent.slice(0, 3), recent.slice(3, 6)].map((col, ci) => (
                                    <li key={ci}><ul className='divide-y divide-line'>
                                        {col.map(({ s, exam, result }) => (
                                            <li key={`${exam._id || exam.id}-${s.id}`} className='px-5 py-3 flex items-center justify-between gap-3'>
                                                <span className='min-w-0'><span className='block text-[13.5px] font-medium text-ink truncate'>{s.name}</span><span className='block text-[12px] text-text-secondary truncate'>{companyOf(exam.title)?.name || exam.title} · {fmt(s.attemptedDate)}</span></span>
                                                <span className='flex items-center gap-2 shrink-0'><span className='text-[13.5px] tabular-nums'>{s.aiScore}</span><ResultBadge result={result} /></span>
                                            </li>
                                        ))}
                                    </ul></li>
                                ))}
                            </ul>
                        )}
                    </Card>

                    {isLab && (
                        <section className='rounded-2xl border border-line bg-card p-5'>
                            <div className='flex items-center justify-between mb-3'><h2 className='text-[15px] font-semibold text-ink'>Practise with a real recruiter</h2><button type='button' onClick={() => navigate('/college/company-drives')} className='inline-flex items-center gap-1 text-[13px] text-accent font-medium hover:underline'>See all 30 <ArrowRight size={14} /></button></div>
                            <div className='flex flex-wrap gap-2.5'>
                                {CAMPUS_COMPANIES.slice(0, 12).map((c) => <button key={c.id} type='button' title={c.name} aria-label={c.name} onClick={() => navigate('/college/company-drives')} className='hover:-translate-y-0.5 transition-transform'><Logo company={c} size={46} /></button>)}
                            </div>
                        </section>
                    )}
                </div>
            )}
            <CreateExamModal open={createOpen} onClose={() => setCreateOpen(false)}
                onCreated={(drive) => { toast.success('Exam created. Add your students to send the invites.'); navigate(`/college/drives/${drive._id || drive.id}`) }} />
        </OrganizationLayout>
    )
}

export default CollegeDashboard
