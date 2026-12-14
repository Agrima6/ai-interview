import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, ArrowRight, Check, CheckCircle2, FileText, Printer, RotateCcw, Sparkles, XCircle } from 'lucide-react'
import { CATEGORY_LABEL } from '../../utils/ats/lexicon'
import { Bar, ScoreRing, toneFor } from './atsUi'

const LEVEL = {
    demonstrated: { label: 'Shown in your experience', cls: 'ok' }, summary: { label: 'In your summary', cls: 'ok' }, listed: { label: 'Only in a list', cls: 'part' },
    implied: { label: 'Implied by another skill', cls: 'part' }, related: { label: 'Similar skill only', cls: 'part' }, missing: { label: 'Missing', cls: 'no' },
}
const TIER = { required: 'Required', responsibilities: 'Part of the role', body: 'Mentioned', preferred: 'Preferred' }
const STATUS_ICON = { pass: CheckCircle2, warn: AlertTriangle, fail: XCircle }

const headline = (r) => {
    if (!r.hasJob) return r.overall >= 80 ? 'Your resume is clean and easy to read' : r.overall >= 60 ? 'Your resume reads well, with room to improve' : 'Your resume needs work before it goes out'
    const t = r.job.title ? ` for ${r.job.title}` : ''
    return `${r.grade.label === 'Excellent' ? 'An excellent' : r.grade.label === 'Strong' ? 'A strong' : r.grade.label === 'Fair' ? 'A fair' : r.grade.label === 'Needs work' ? 'A weak' : 'A poor'} match${t}`
}

function Overview({ r }) {
    const top = r.actions.slice(0, 7)
    const left = r.actions.length - top.length
    const potential = Math.min(100 - r.overall, Math.round(top.reduce((s, a) => s + a.gain, 0)))
    return (
        <>
            <div className="pn">
                <h3>Fix these first</h3>
                <p className="sub">Ordered by how much each change helps. The points are estimates of what each fix is worth in this score{potential > 0 ? `; together these could add up to ${potential} points` : ''}.</p>
                {top.length === 0 && <p className="sub" style={{ marginTop: 18 }}>Nothing important to fix. Your resume is in good shape for this job.</p>}
                {top.map((a, i) => (
                    <div className="fix" key={`${a.kind}-${a.title}`}>
                        <span className="n">{i + 1}</span>
                        <div><h4>{a.title}<span className={`pri ${a.priority}`}>{a.priority}</span></h4><p>{a.detail}</p></div>
                        {a.gain >= 0.5 && <span className="gain">+{a.gain >= 10 ? Math.round(a.gain) : a.gain.toFixed(1)} pts</span>}
                    </div>
                ))}
                {left > 0 && <p className="sub" style={{ marginTop: 14 }}>{left} smaller suggestions are in the other tabs.</p>}
            </div>
            {r.hasJob && (
                <div className="pn">
                    <h3>What the job asked for, and what your resume showed</h3>
                    <div className="cov" style={{ marginTop: 18 }}>
                        {[['required', 'Required skills'], ['responsibilities', 'Skills in the duties'], ['preferred', 'Nice-to-have skills']].map(([k, label]) => {
                            const s = r.keywords[k]
                            return <div key={k}><strong>{s.total ? `${s.found}/${s.total}` : '-'}</strong><small>{label} found{s.partial ? `, ${s.partial} partly` : ''}</small></div>
                        })}
                    </div>
                    <div className="chips">
                        {r.keywords.items.slice(0, 24).map((t) => { const c = t.credit >= 0.7 ? 'ok' : t.credit > 0 ? 'part' : 'no'; const I = c === 'ok' ? Check : c === 'part' ? AlertTriangle : XCircle; return <span key={t.name} className={`chip ${c}`}><I size={14} aria-hidden="true" />{t.name}</span> })}
                    </div>
                </div>
            )}
        </>
    )
}

function Keywords({ r }) {
    const [view, setView] = useState('all')
    const [open, setOpen] = useState(null)
    if (!r.hasJob) return <div className="pn"><h3>Keywords</h3><p className="sub">Add a job description and run the check again to see which of its skills your resume shows.</p></div>
    const list = r.keywords.items.filter((t) => (view === 'all' ? true : view === 'missing' ? t.credit === 0 : view === 'found' ? t.credit >= 0.7 : t.credit > 0 && t.credit < 0.7))
    const counts = { all: r.keywords.items.length, found: r.keywords.found.length, partial: r.keywords.partial.length, missing: r.keywords.missing.length }
    return (
        <div className="pn">
            <h3>Keywords and skills</h3>
            <p className="sub">Each skill the job asks for, and what your resume shows. A skill shown in a job or project counts fully; one only in a list counts less.</p>
            <div className="seg" role="group" aria-label="Filter" style={{ marginTop: 18 }}>
                {[['all', 'All'], ['found', 'Found'], ['partial', 'Partly'], ['missing', 'Missing']].map(([id, label]) => <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}>{label} {counts[id]}</button>)}
            </div>
            {list.length === 0 && <p className="sub">Nothing here.</p>}
            {list.map((t) => {
                const lv = LEVEL[t.level]
                return (
                    <div className="kw" key={t.name}>
                        <div><b>{t.name}</b><div style={{ fontSize: 12.5, color: 'var(--soft)', marginTop: 2 }}>{TIER[t.tier]}{t.kind === 'skill' ? ` - ${CATEGORY_LABEL[t.cat] || ''}` : ' - keyword from the ad'}</div></div>
                        <div className="why">
                            {t.credit > 0 ? (
                                <>
                                    {t.via ? `Counted because you list ${t.via}.` : `Found ${t.count} time${t.count > 1 ? 's' : ''} (${t.where.join(', ')}).`}
                                    {t.snippet && <button type="button" className="at-link" style={{ marginLeft: 8 }} onClick={() => setOpen(open === t.name ? null : t.name)}>{open === t.name ? 'Hide' : 'Show where'}</button>}
                                    {open === t.name && <q>{t.snippet}</q>}
                                </>
                            ) : (r.actions.find((a) => a.term === t.name)?.detail || 'Not found in your resume.')}
                        </div>
                        <span className={`lvl ${lv.cls}`}>{lv.label}</span>
                    </div>
                )
            })}
        </div>
    )
}

function Format({ r }) {
    const fails = r.checks.filter((c) => c.status !== 'pass').length
    return (
        <>
            <div className="pn">
                <h3>Can a system read your resume?</h3>
                <p className="sub">{fails ? `${fails} thing${fails > 1 ? 's' : ''} could make a parser misread or skip part of your resume.` : 'No parsing problems found.'}</p>
                <div style={{ marginTop: 14 }}>
                    {r.checks.map((c) => {
                        const I = STATUS_ICON[c.status]
                        return (
                            <div className="chk" key={c.id}>
                                <span className={`si ${c.status}`}><I size={18} aria-hidden="true" /></span>
                                <div><h4>{c.label}</h4><p>{c.detail}</p>{c.fix && <div className="fx"><b>Fix: </b>{c.fix}</div>}</div>
                            </div>
                        )
                    })}
                </div>
            </div>
            <div className="pn">
                <h3>Contact details and sections</h3>
                <div style={{ marginTop: 14 }}>
                    {r.completeness.map((c) => {
                        const I = c.ok ? CheckCircle2 : AlertTriangle
                        return (
                            <div className="chk" key={c.id}>
                                <span className={`si ${c.ok ? 'pass' : 'warn'}`}><I size={18} aria-hidden="true" /></span>
                                <div><h4>{c.label}</h4><p>{c.detail}</p>{c.fix && <div className="fx"><b>Fix: </b>{c.fix}</div>}</div>
                            </div>
                        )
                    })}
                </div>
            </div>
        </>
    )
}

function Writing({ r }) {
    const b = r.bullets
    const worst = [...b.rows].filter((x) => x.severity > 0).sort((a, c) => c.severity - a.severity).slice(0, 6)
    const pct = (n) => `${Math.round(n * 100)}%`
    if (!b.n) return <div className="pn"><h3>How your bullets read</h3><p className="sub">No bullet points were found under your experience or projects. Describe each role in 3 to 5 short bullets that start with an action verb and carry a number.</p></div>
    return (
        <div className="pn">
            <h3>How your bullets read</h3>
            <p className="sub">Recruiters skim. The strongest bullets start with what you did and end with a result you can count.</p>
            <div className="stats4">
                <div className="stat"><strong style={{ color: toneFor(b.verbRatio * 100).c }}>{pct(b.verbRatio)}</strong><small>start with an action verb</small></div>
                <div className="stat"><strong style={{ color: toneFor(Math.min(100, b.metricRatio * 200)).c }}>{pct(b.metricRatio)}</strong><small>contain a number</small></div>
                <div className="stat"><strong style={{ color: b.weakRatio > 0.15 ? '#D93A52' : '#0F8A6B' }}>{b.rows.filter((x) => x.weak).length}</strong><small>weak openings</small></div>
                <div className="stat"><strong>{b.avgWords}</strong><small>words per bullet (aim 12 to 25)</small></div>
            </div>
            {b.repeated.length > 0 && <p className="sub" style={{ marginTop: 14 }}>You start {b.repeated.map((x) => `${x.count} bullets with "${x.word}"`).join(' and ')}. Vary your verbs.</p>}
            {r.filler.length > 0 && <p className="sub" style={{ marginTop: 8 }}>Filler to cut: {r.filler.map((f) => `"${f}"`).join(', ')}.</p>}
            {worst.length === 0 && <p className="sub" style={{ marginTop: 18 }}>Every bullet starts well and carries a result.</p>}
            {worst.map((w) => (
                <div className="bl" key={w.text}>
                    <p className="t">{w.text}</p>
                    <ul>{w.issues.map((i) => <li key={i}>{i}</li>)}</ul>
                    {w.rewrite && <div className="rw"><b>Start it like this</b>{w.rewrite}</div>}
                </div>
            ))}
        </div>
    )
}

function Fit({ r }) {
    if (!r.hasJob) return <div className="pn"><h3>Fit for the role</h3><p className="sub">Add a job description to see how your title, years of experience and education compare with what the job asks for.</p></div>
    const e = r.experience; const t = r.title
    const need = e.requiredYears || 0
    const scale = Math.max(need * 1.4, e.years * 1.15, 3)
    return (
        <div className="fit">
            <div className="pn">
                <h3>Job title and level</h3>
                {t ? (
                    <>
                        <p className="sub">The job is "{t.wantTitle}"{r.job.seniority ? ` (${r.job.seniority} level)` : ''}.</p>
                        <div className="stat" style={{ marginTop: 16 }}><strong style={{ color: toneFor(t.score).c }}>{Math.round(t.score)}</strong><small>title fit out of 100</small></div>
                        <p className="sub" style={{ marginTop: 12 }}>{t.bestTitle ? `Your closest title: "${t.bestTitle}".` : 'No job title in your resume closely matches this one; the score also looks at your headline, summary and skills.'}</p>
                        {t.levelNote && <p className="at-warn">{t.levelNote}</p>}
                    </>
                ) : <p className="sub">The job description does not state a clear job title.</p>}
            </div>
            <div className="pn">
                <h3>Experience and education</h3>
                <p className="sub">{e.yearsNote}</p>
                <div className="meter" aria-hidden="true">
                    <i style={{ width: `${Math.min(100, (e.years / scale) * 100)}%` }} />
                    {need > 0 && <u style={{ left: `${Math.min(100, (need / scale) * 100)}%` }} data-l={`${need}+ yrs asked`} />}
                </div>
                <p className="sub">Your resume shows about <b>{e.years}</b> years{need ? ` against ${need}+ asked.` : '.'}</p>
                {e.eduNote && <p className="sub" style={{ marginTop: 12 }}>{e.eduNote}</p>}
                {r.parsed.entries.length === 0 && <p className="at-warn">No dated jobs were read, so years of experience could not be counted. Check your date formats.</p>}
            </div>
        </div>
    )
}

function AtsView({ r }) {
    const p = r.parsed
    const row = (k, v) => v ? [<dt key={`${k}t`}>{k}</dt>, <dd key={`${k}d`}>{v}</dd>] : [<dt key={`${k}t`}>{k}</dt>, <dd key={`${k}d`} style={{ color: '#D93A52' }}>Not found</dd>]
    return (
        <>
            <div className="pn">
                <h3>How a system parsed you</h3>
                <p className="sub">This is the profile an applicant tracking system would build from your file. If something is wrong or missing here, it is wrong or missing for the recruiter's search too.</p>
                <div className="prof" style={{ marginTop: 18 }}>
                    <dl className="kv">
                        {row('Name', p.contact.name)}{row('Email', p.contact.email)}{row('Phone', p.contact.phone)}{row('LinkedIn', p.contact.linkedin)}{row('GitHub', p.contact.github)}{row('Experience', p.years ? `${p.years} years` : null)}
                        {row('Highest degree', p.bestDegree?.label)}{row('Sections found', p.sections.map((s) => s[0].toUpperCase() + s.slice(1)).join(', '))}
                    </dl>
                    <div>
                        <h4 style={{ fontSize: 15, marginBottom: 6 }}>Jobs read from your resume</h4>
                        {p.entries.length === 0 ? <p className="sub">No dated jobs found.</p> : (
                            <div className="tl">{p.entries.map((e) => <div key={`${e.title}${e.range}`}><b>{e.title || 'Title not read'}</b><small>{[e.company, e.range].filter(Boolean).join(' - ')}{e.intern ? ' - internship' : ''}</small></div>)}</div>
                        )}
                    </div>
                </div>
            </div>
            <div className="pn">
                <h3>Skills it found</h3>
                <p className="sub">Skills a system can pick out of your resume. Green ones are what this job asked for.</p>
                <div className="chips" style={{ marginTop: 16 }}>
                    {r.shown.slice(0, 40).map((s) => <span key={s.name} className={`chip ${s.asked ? 'ok' : ''}`} style={s.asked ? undefined : { background: '#F6EEF0', color: '#5E4E55' }}>{s.name}{s.count > 1 && <small>x{s.count}</small>}</span>)}
                    {r.shown.length === 0 && <p className="sub">No known skills were recognised. Add a Skills section with your tools and technologies.</p>}
                </div>
            </div>
        </>
    )
}

function JobAd({ r }) {
    if (!r.hasJob) return <div className="pn"><h3>Job description</h3><p className="sub">No job description was added.</p></div>
    return (
        <div className="pn">
            <h3>The job description, marked</h3>
            <p className="sub">Every skill the job names is marked by whether your resume shows it.</p>
            <div className="legend" style={{ marginTop: 14 }}><span style={{ color: '#0F8A6B' }}>Found</span><span style={{ color: '#C27A06' }}>Partly (implied or similar)</span><span style={{ color: '#D93A52' }}>Missing</span></div>
            <div className="jd">{r.highlights.map((h, i) => (h.status ? <mark key={i} className={h.status}>{h.text}</mark> : <span key={i}>{h.text}</span>))}</div>
        </div>
    )
}

export default function ResultsPanel({ result: r, onReset }) {
    const [tab, setTab] = useState('overview')
    const tone = toneFor(r.overall)
    const tabs = useMemo(() => [
        { id: 'overview', label: 'Fix first', n: r.actions.length ? Math.min(7, r.actions.length) : null },
        ...(r.hasJob ? [{ id: 'keywords', label: 'Keywords', n: r.keywords.missing.length || null }] : []),
        { id: 'format', label: 'Parsing and layout', n: r.checks.filter((c) => c.status !== 'pass').length + r.completeness.filter((c) => !c.ok).length || null },
        { id: 'writing', label: 'Writing', n: r.bullets.rows.filter((x) => x.severity > 0).length || null },
        ...(r.hasJob ? [{ id: 'fit', label: 'Title and experience' }] : []),
        { id: 'view', label: 'How an ATS sees you' },
        ...(r.hasJob ? [{ id: 'job', label: 'Job description' }] : []),
    ], [r])
    const panels = { overview: <Overview r={r} />, keywords: <Keywords r={r} />, format: <Format r={r} />, writing: <Writing r={r} />, fit: <Fit r={r} />, view: <AtsView r={r} />, job: <JobAd r={r} /> }
    const onKey = (e) => {
        const i = tabs.findIndex((t) => t.id === tab)
        if (e.key === 'ArrowRight') { setTab(tabs[(i + 1) % tabs.length].id); e.preventDefault() }
        if (e.key === 'ArrowLeft') { setTab(tabs[(i - 1 + tabs.length) % tabs.length].id); e.preventDefault() }
    }
    return (
        <div className="rs" id="results">
            <div className="rs-top">
                <ScoreRing value={r.overall} />
                <div>
                    <span className="rs-grade" style={{ background: tone.bg, color: tone.c }}><Sparkles size={15} aria-hidden="true" />{r.grade.label}</span>
                    <h2 className="rs-title">{headline(r)}</h2>
                    <p className="rs-note">{r.grade.note}{r.hasJob ? '' : ' Add a job description to also check how well it fits a role.'}</p>
                    <div className="rs-bars">
                        {r.hasJob && <Bar label="Skills and keywords" value={r.match.keywords} hint="How much of what the job asks for your resume shows" />}
                        {r.hasJob && r.match.title !== null && <Bar label="Title and level" value={r.match.title} hint="How closely your titles and seniority resemble the role" />}
                        {r.hasJob && <Bar label="Experience and education" value={r.match.experience} hint="Your years and degree against what the job asks" />}
                        <Bar label="Parsing and layout" value={r.health.format} hint="Whether a system can read the file in the right order" />
                        <Bar label="Writing quality" value={r.health.content} hint="Action verbs, numbers and clear bullets" />
                        <Bar label="Completeness" value={r.health.completeness} hint="Contact details and the sections a recruiter expects" />
                    </div>
                </div>
            </div>

            <div className="rs-tabs" role="tablist" aria-label="Result sections" onKeyDown={onKey}>
                {tabs.map((t) => (
                    <button key={t.id} id={`tab-${t.id}`} type="button" role="tab" className="rs-tab" aria-selected={tab === t.id} aria-controls={`panel-${t.id}`} tabIndex={tab === t.id ? 0 : -1} onClick={() => setTab(t.id)}>
                        {t.label}{t.n ? <em>{t.n}</em> : null}
                    </button>
                ))}
            </div>
            {tabs.map((t) => <div key={t.id} id={`panel-${t.id}`} role="tabpanel" aria-labelledby={`tab-${t.id}`} className="rs-panel" hidden={tab !== t.id}>{panels[t.id]}</div>)}

            <div className="rs-foot">
                <button type="button" className="at-ghost" onClick={() => window.print()}><Printer size={17} aria-hidden="true" />Save as PDF</button>
                <button type="button" className="at-ghost" onClick={onReset}><RotateCcw size={17} aria-hidden="true" />Check another</button>
                <Link to="/register" className="at-btn" style={{ marginLeft: 'auto' }}>Practise the interview for this role <ArrowRight size={18} aria-hidden="true" /></Link>
            </div>
            <p className="rs-disc"><FileText size={14} style={{ verticalAlign: '-2px', marginRight: 6 }} aria-hidden="true" />This is an independent estimate made in your browser. Employers use many different systems and none of them publishes a score, so treat it as a guide to what to fix, not a prediction. Your resume was not uploaded or stored.</p>
        </div>
    )
}
