import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertCircle, Check, FileText, FileUp, Lock, Sparkles, Upload, X } from 'lucide-react'
import { ACCEPT, analyze, extractFile, SAMPLES } from '../../utils/ats'
import ResultsPanel from './ResultsPanel'

const STEPS = ['Reading your resume', 'Finding sections, dates and contact details', 'Reading the job description', 'Matching skills and keywords', 'Checking layout and writing', 'Scoring and ordering the fixes']
const words = (t) => (String(t).match(/\S+/g) || []).length
const fmtSize = (b) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`)

function Drop({ label, hint, file, busy, onFile, onClear, id }) {
    const [over, setOver] = useState(false)
    const input = useRef(null)
    const take = (list) => { const f = list?.[0]; if (f) onFile(f) }
    if (file) {
        const m = file.meta || {}
        return (
            <div className="at-file">
                <span className="ic"><FileText size={22} aria-hidden="true" /></span>
                <div style={{ minWidth: 0 }}>
                    <b>{file.name}</b>
                    <small>{words(file.text)} words read{m.pages ? ` from ${m.pages} page${m.pages > 1 ? 's' : ''}` : ''}</small>
                    <div className="at-tags">
                        {words(file.text) >= 60 ? <span className="at-tag ok">Text readable</span> : <span className="at-tag warn">Almost no text: scanned or image-only?</span>}
                        {m.columns && <span className="at-tag warn">Columns detected</span>}
                        {m.tables && <span className="at-tag warn">Tables</span>}
                    </div>
                </div>
                <button type="button" className="at-link" style={{ marginLeft: 'auto' }} onClick={onClear} aria-label={`Remove ${file.name}`}><X size={18} aria-hidden="true" /></button>
            </div>
        )
    }
    return (
        <div className={`at-drop${over ? ' over' : ''}`} role="button" tabIndex={0} aria-label={label} aria-busy={busy}
            onClick={() => input.current?.click()} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.current?.click() } }}
            onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files) }}>
            <span className="ic">{busy ? <Sparkles size={26} aria-hidden="true" /> : <Upload size={26} aria-hidden="true" />}</span>
            <strong>{busy ? 'Reading the file...' : label}</strong>
            <span>{hint}</span>
            <input ref={input} id={id} type="file" accept={ACCEPT} hidden onChange={(e) => { take(e.target.files); e.target.value = '' }} />
        </div>
    )
}

export default function CheckerSection() {
    const [resume, setResume] = useState(null)             // { name, text, meta }
    const [pasteResume, setPasteResume] = useState(false)
    const [resumeText, setResumeText] = useState('')
    const [jobText, setJobText] = useState('')
    const [busy, setBusy] = useState({ resume: false, job: false })
    const [error, setError] = useState('')
    const [phase, setPhase] = useState('idle')              // idle | scanning | done
    const [step, setStep] = useState(0)
    const [result, setResult] = useState(null)
    const top = useRef(null)
    const out = useRef(null)
    const jobInput = useRef(null)

    const readFile = useCallback(async (file, kind) => {
        setError(''); setBusy((b) => ({ ...b, [kind]: true }))
        try {
            const r = await extractFile(file)
            if (kind === 'resume') { setResume({ name: r.fileName, text: r.text, meta: r.meta }); setPasteResume(false) }
            else setJobText(r.text)
        } catch (e) { setError(e.message || 'That file could not be read.') } finally { setBusy((b) => ({ ...b, [kind]: false })) }
    }, [])

    const loadSample = (s) => { setError(''); setResume(null); setResumeText(s.resume); setPasteResume(true); setJobText(s.job) }
    const resumeBody = resume ? resume.text : resumeText
    const meta = resume ? resume.meta : { fileType: 'text' }

    const run = async () => {
        setError('')
        if (words(resumeBody) < 60) { setError(resume ? 'Hardly any text could be read from that file. If it is a scan or a picture, export a text PDF or a Word file instead.' : 'Add your resume first: upload a file or paste the text.'); return }
        if (jobText.trim() && words(jobText) < 25) { setError('The job description is very short. Paste the whole posting (responsibilities and requirements), or clear it to check the resume on its own.'); return }
        setPhase('scanning'); setStep(0)
        setTimeout(() => top.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50)
        let result
        try { result = analyze({ resumeText: resumeBody, jobText, meta }) } catch (e) { console.error('ATS check failed', e); setPhase('idle'); setError('Something went wrong while checking. Try again, or paste your resume as text.'); return }
        const delay = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : 330
        for (let i = 1; i <= STEPS.length; i += 1) { await new Promise((r) => setTimeout(r, delay)); setStep(i) }
        setResult(result); setPhase('done')
    }
    useEffect(() => { if (phase === 'done') setTimeout(() => out.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120) }, [phase])

    const reset = () => { setPhase('idle'); setResult(null); setTimeout(() => top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 40) }
    const ready = words(resumeBody) >= 60

    return (
        <div ref={top} className="at-input">
            <div className="at-grid2">
                <div className="at-card" data-rv="0">
                    <div className="at-step"><i>1</i><h3>Your resume</h3><small>PDF, DOCX or TXT</small></div>
                    {!pasteResume ? (
                        <Drop id="ats-resume" label="Drop your resume here" hint="or click to choose a file. It is read on your device." file={resume} busy={busy.resume} onFile={(f) => readFile(f, 'resume')} onClear={() => setResume(null)} />
                    ) : (
                        <textarea className="at-ta" aria-label="Resume text" placeholder="Paste your resume text here" value={resumeText} onChange={(e) => setResumeText(e.target.value)} />
                    )}
                    <div className="at-row">
                        <button type="button" className="at-link" onClick={() => { setPasteResume((p) => !p); setResume(null) }}>{pasteResume ? 'Upload a file instead' : 'Paste text instead'}</button>
                        {pasteResume && <span className="at-count">{words(resumeText)} words</span>}
                    </div>
                </div>
                <div className="at-card" data-rv="120">
                    <div className="at-step"><i>2</i><h3>The job description</h3><small>Optional, but it unlocks the match score</small></div>
                    <textarea className="at-ta" aria-label="Job description" placeholder="Paste the full job posting here: the title, responsibilities and requirements" value={jobText} onChange={(e) => setJobText(e.target.value)} />
                    <div className="at-row">
                        <button type="button" className="at-link" onClick={() => jobInput.current?.click()} disabled={busy.job}><FileUp size={15} style={{ verticalAlign: '-3px', marginRight: 6 }} aria-hidden="true" />{busy.job ? 'Reading...' : 'Upload it as a file'}</button>
                        {jobText && <button type="button" className="at-link" onClick={() => setJobText('')}>Clear</button>}
                        <span className="at-count">{words(jobText)} words</span>
                        <input ref={jobInput} type="file" accept={ACCEPT} hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) readFile(f, 'job'); e.target.value = '' }} />
                    </div>
                </div>
            </div>

            {error && <div className="at-err" role="alert"><AlertCircle size={20} aria-hidden="true" style={{ flex: '0 0 auto' }} />{error}</div>}
            {!jobText.trim() && ready && phase === 'idle' && <div className="at-warn">No job description added. You will get a check of the resume itself, without a match score. Add a posting to see which keywords you are missing.</div>}

            <div className="at-runbar">
                <button type="button" className="at-btn" onClick={run} disabled={phase === 'scanning' || busy.resume || busy.job}>{phase === 'scanning' ? 'Checking...' : 'Check my resume'}<Check size={18} aria-hidden="true" /></button>
                <span className="at-note"><Lock size={18} aria-hidden="true" />Your resume is read in this browser tab. It is not uploaded or saved.</span>
            </div>
            <div className="at-samples">
                <span>No resume to hand? Try a sample:</span>
                {SAMPLES.map((s) => <button key={s.id} type="button" className="at-ghost" style={{ padding: '8px 16px', minHeight: 40, fontSize: 14 }} onClick={() => loadSample(s)}>{s.label}</button>)}
            </div>

            {phase === 'scanning' && (
                <div className="at-scan" role="status" aria-live="polite">
                    <div className="at-scan-doc" aria-hidden="true">{Array.from({ length: 12 }, (_, i) => <i key={i} />)}</div>
                    <ul>{STEPS.map((s, i) => <li key={s} className={i < step ? 'done' : i === step ? 'on' : ''}><span className="dot">{i < step && <Check size={13} aria-hidden="true" />}</span>{s}</li>)}</ul>
                </div>
            )}
            <div ref={out}>{phase === 'done' && result && <ResultsPanel result={result} onReset={reset} />}</div>
        </div>
    )
}
