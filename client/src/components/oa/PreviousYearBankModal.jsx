import React, { useMemo, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { ExternalLink } from 'lucide-react'
import { oaApi } from '../../api/oaApi'
import Button from '../Button'
import Modal from '../ui/Modal'
import { useToast } from '../ui/Toast'
import { CAMPUS_COMPANIES } from '../../data/campusCompanies'
import { getBank, bankCompanyIds, BANK_CATEGORIES } from '../../data/interviewBank'
import { inputClass } from './oaFormat'

const OPEN_ENDED = new Set(['Behavioural', 'HR', 'Projects'])

/** The paper setter picks previous-year questions that real candidates reported for a company and adds them to this test. */
export default function PreviousYearBankModal({ open, onClose, assessment, onDone }) {
    const toast = useToast()
    const companies = CAMPUS_COMPANIES.filter((c) => bankCompanyIds.includes(c.id))
    const [companyId, setCompanyId] = useState(companies[0]?.id)
    const [cat, setCat] = useState('All')
    const [year, setYear] = useState('All')
    const [query, setQuery] = useState('')
    const [sectionId, setSectionId] = useState(assessment.sections[0]?.id)
    const [marks, setMarks] = useState('5')
    const [picked, setPicked] = useState(new Set())
    const bank = useMemo(() => getBank(companyId), [companyId])
    const years = useMemo(() => [...new Set((bank?.items || []).flatMap((i) => i.years))].sort((a, b) => b - a), [bank])
    const rows = (bank?.items || []).filter((i) => (cat === 'All' || i.category === cat) && (year === 'All' || i.years.includes(Number(year))) && (!query.trim() || i.text.toLowerCase().includes(query.trim().toLowerCase())))
    const company = companies.find((c) => c.id === companyId)

    const add = useMutation({
        mutationFn: () => oaApi.addQuestions(assessment.id, {
            sectionId, source: 'UPLOAD',
            questions: bank.items.filter((i) => picked.has(i.id)).map((i) => ({
                sectionId, type: OPEN_ENDED.has(i.category) ? 'LONG' : 'SHORT', text: i.text, options: [], correct: '', marks: Number(marks) || 5, negativeMarks: 0,
                keywords: '', modelAnswer: '', difficulty: i.category === 'DSA' || i.category === 'System design' ? 'HARD' : 'MEDIUM',
                explanation: `Reported in ${company.name} interviews${i.years.length ? ` (${i.years.join(', ')})` : ''}. Source: ${i.sources[0].url}`.slice(0, 1000),
            })),
        }),
        onSuccess: () => { toast.success(`${picked.size} previous-year question${picked.size === 1 ? '' : 's'} added.`); onDone?.(); onClose() },
        onError: (err) => toast.error(err.message || 'Could not add the questions.'),
    })
    const toggle = (id) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })

    return (
        <Modal open={open} onClose={onClose} title='Previous-year questions by company' size='xl'
            footer={<><Button variant='secondary' size='sm' onClick={onClose}>Close</Button><Button size='sm' disabled={!picked.size || add.isPending} onClick={() => add.mutate()}>{add.isPending ? 'Adding…' : `Add ${picked.size || ''} to this test`}</Button></>}>
            <p className='text-[13.5px] text-text-secondary mb-3'>Questions that candidates publicly reported being asked, each with its year and source. They are added as written answers; you can edit marks and add a model answer afterwards.</p>
            <div className='grid gap-2 sm:grid-cols-4 mb-3'>
                <select aria-label='Company' className={inputClass} value={companyId} onChange={(e) => { setCompanyId(e.target.value); setPicked(new Set()); setCat('All'); setYear('All') }}>{companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
                <select aria-label='Category' className={inputClass} value={cat} onChange={(e) => setCat(e.target.value)}><option value='All'>All categories</option>{BANK_CATEGORIES.filter((c) => bank?.items.some((i) => i.category === c)).map((c) => <option key={c}>{c}</option>)}</select>
                <select aria-label='Year' className={inputClass} value={year} onChange={(e) => setYear(e.target.value)}><option value='All'>Any year</option>{years.map((y) => <option key={y}>{y}</option>)}</select>
                <select aria-label='Section' className={inputClass} value={sectionId} onChange={(e) => setSectionId(e.target.value)}>{assessment.sections.map((s, i) => <option key={s.id} value={s.id}>{s.title || `Section ${i + 1}`}</option>)}</select>
            </div>
            <div className='flex gap-2 mb-3'>
                <input aria-label='Search' placeholder='Search questions…' className={`${inputClass} flex-1`} value={query} onChange={(e) => setQuery(e.target.value)} />
                <label className='flex items-center gap-2 text-[12.5px] text-text-secondary'>Marks each<input type='number' min={1} max={100} className={`${inputClass} w-20`} value={marks} onChange={(e) => setMarks(e.target.value)} /></label>
            </div>
            <div className='flex items-center justify-between text-[12.5px] text-text-secondary mb-1.5'>
                <span>{rows.length} question{rows.length === 1 ? '' : 's'} · {picked.size} selected</span>
                <span className='flex gap-3'><button type='button' className='font-semibold hover:text-ink' onClick={() => setPicked((s) => new Set([...s, ...rows.map((r) => r.id)]))}>Select shown</button><button type='button' className='font-semibold hover:text-ink' onClick={() => setPicked(new Set())}>Clear</button></span>
            </div>
            <ul className='max-h-[46vh] overflow-y-auto space-y-1.5 pr-1'>
                {rows.map((i) => (
                    <li key={i.id} className={`flex gap-2.5 items-start rounded-lg border p-2.5 ${picked.has(i.id) ? 'border-accent bg-accent/5' : 'border-line'}`}>
                        <input type='checkbox' checked={picked.has(i.id)} onChange={() => toggle(i.id)} aria-label={`Select: ${i.text}`} className='mt-1' />
                        <div className='min-w-0 flex-1'>
                            <p className='text-[13px] text-ink'>{i.text}</p>
                            <p className='mt-1 flex flex-wrap gap-x-2 text-[11.5px] text-text-secondary'><span className='font-semibold'>{i.category}</span><span>· {i.round}</span><span>· {i.years.length ? i.years.join(', ') : 'year not stated'}</span>
                                <a href={i.sources[0].url} target='_blank' rel='noreferrer' className='inline-flex items-center gap-0.5 text-accent hover:underline'>source <ExternalLink size={10} /></a></p>
                        </div>
                    </li>
                ))}
                {rows.length === 0 && <li className='py-6 text-center text-[13px] text-text-secondary'>No question matches.</li>}
            </ul>
        </Modal>
    )
}
