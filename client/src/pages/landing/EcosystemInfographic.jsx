import { Building2, GraduationCap, UserRound, ScanFace, ShieldCheck, BarChart3, FileSearch, ArrowDown, ArrowUp } from 'lucide-react'
import { IMG } from './landingAssets'
import useInView from './useInView'

// "The connected ecosystem": who is on the platform, what each side sends in, what comes back, and what happens in the middle.
// Drawn as a diagram with animated flows so the whole product can be understood at a glance.
const SIDES = [
    { id: 'org', icon: Building2, tint: '#A3123A', bg: '#FFF1F3', title: 'Organizations', tag: 'Hire', points: ['Create role-based interview templates', 'Invite candidates in bulk', 'Rank, compare and shortlist'] },
    { id: 'cand', icon: UserRound, tint: '#B35400', bg: '#FFF4E6', title: 'Candidates', tag: 'Interview and grow', points: ['Take AI interviews on their own time', 'Practise HR and technical rounds', 'Get scored, personal feedback'] },
    { id: 'col', icon: GraduationCap, tint: '#0B6B52', bg: '#E8F6F1', title: 'Colleges', tag: 'Prepare and place', points: ['Assign drives to whole cohorts', 'Track placement readiness', 'See results across a campus'] },
]
const VIZ = {
    org: [['Priya S.', '92', '92%', 0], ['Rahul M.', '86', '86%', 0.4], ['Anita K.', '79', '79%', 0.8]],
    cand: [['Communication', '88', '88%', 0], ['Technical', '84', '84%', 0.4], ['Confidence', '91', '91%', 0.8]],
    col: [['CSE batch', '78%', '78%', 0], ['ECE batch', '64%', '64%', 0.4], ['MBA batch', '71%', '71%', 0.8]],
}
const ENGINE = [[ScanFace, 'AI interviewer'], [ShieldCheck, 'Live proctoring'], [BarChart3, 'Scoring engine'], [FileSearch, 'Evidence report']]
const STEPS = [
    ['1', 'Set up', 'Organizations and colleges create roles, templates and drives.'],
    ['2', 'Interview', 'Candidates join by link and meet the AI interviewer, with live integrity checks.'],
    ['3', 'Score', 'Every answer is scored on content and communication, with evidence kept.'],
    ['4', 'Decide and grow', 'Ranked results go to hirers; scores and feedback go to candidates and colleges.'],
]
// Flows between the cards and the hub, in the 1200 x 660 drawing space: id, path, colour, label position (%), label text, direction label
const FLOWS = [
    { id: 'f1', d: 'M338 128 C 430 128, 440 250, 512 282', c: '#E94B6A', dur: 3.6, lx: 35.5, ly: 13, t: 'Roles, templates, invites' },
    { id: 'f2', d: 'M512 322 C 440 340, 420 224, 338 214', c: '#A3123A', dur: 4.2, lx: 35.5, ly: 37, t: 'Ranked shortlist, reports', back: true },
    { id: 'f3', d: 'M688 282 C 760 250, 770 128, 862 128', c: '#FF9466', dur: 3.8, lx: 64.5, ly: 13, t: 'Interview links, questions' },
    { id: 'f4', d: 'M862 214 C 780 224, 760 340, 688 322', c: '#F5B53F', dur: 4.4, lx: 64.5, ly: 37, t: 'Answers, video, audio', back: true },
    { id: 'f5', d: 'M570 540 C 570 500, 570 470, 570 438', c: '#0F8A6B', dur: 3.2, lx: 41, ly: 66.5, t: 'Drives, cohorts' },
    { id: 'f6', d: 'M630 438 C 630 470, 630 500, 630 540', c: '#2E9E6E', dur: 3.5, lx: 59, ly: 66.5, t: 'Readiness reports', back: true },
]

function Card({ s, style, cls = '' }) {
    const Icon = s.icon
    return (
        <article className={`eco-card ${cls}`} style={{ ...style, '--tint': s.tint, '--bg': s.bg }}>
            <header><span className="eco-ic"><Icon size={22} aria-hidden="true" /></span><div><h3>{s.title}</h3><small>{s.tag}</small></div></header>
            <ul>{s.points.map((p) => <li key={p}>{p}</li>)}</ul>
            <div className="eco-viz" aria-hidden="true">
                {VIZ[s.id].map(([l, v, w, d]) => (
                    <div className="row" key={l}><span>{l}</span><span className="bar" style={{ '--w': w, '--d': `${d}s` }}><i /></span><b>{v}</b></div>
                ))}
                {s.id === 'col' && <span className="eco-badge"><span className="eco-cap"><GraduationCap size={14} /></span> 128 students placement-ready</span>}
                {s.id === 'cand' && <span className="eco-badge">Overall 87 / 100</span>}
                {s.id === 'org' && <span className="eco-badge">Top matches ranked</span>}
            </div>
        </article>
    )
}

export default function EcosystemInfographic() {
    const [ref, seen] = useInView(0.2)
    const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const [org, cand, col] = SIDES
    return (
        <section id="ecosystem" className={`pad eco${seen ? ' is-in' : ''}`} ref={ref} aria-labelledby="eco-h" style={{ maxWidth: 1320, margin: '0 auto', padding: '30px 40px 110px' }}>
            <div className="eco-head">
                <p className="eco-eyebrow">THE CONNECTED ECOSYSTEM</p>
                <h2 id="eco-h" className="eco-title">One platform. <span className="gt">Three sides.</span> One loop.</h2>
                <p className="eco-lead">Hirers, colleges and candidates all work in the same place, so a role created on one side becomes an interview, a score and a decision on the others.</p>
            </div>

            <div className="eco-stage">
                <svg className="eco-svg" viewBox="0 0 1200 660" preserveAspectRatio="none" aria-hidden="true">
                    <defs>{FLOWS.map((f) => <linearGradient key={f.id} id={`g-${f.id}`}><stop offset="0" stopColor={f.c} stopOpacity=".15" /><stop offset="1" stopColor={f.c} /></linearGradient>)}</defs>
                    {FLOWS.map((f) => <path key={f.id} id={f.id} d={f.d} className="eco-path" stroke={f.c} />)}
                    {!reduced && seen && FLOWS.map((f, i) => (
                        <g key={`d-${f.id}`}>
                            {[0, 1.2].map((o) => <circle key={o} r="5.5" fill={f.c}><animateMotion dur={`${f.dur}s`} begin={`${i * 0.4 + o}s`} repeatCount="indefinite" path={f.d} /></circle>)}
                        </g>
                    ))}
                </svg>

                <Card s={org} cls="eco-pos-org" />
                <Card s={cand} cls="eco-pos-cand" />
                <Card s={col} cls="eco-pos-col" />

                <div className="eco-hub" role="img" aria-label="WorkmateIQ platform: AI interviewer, live proctoring, scoring engine and evidence report">
                    <div className="eco-core"><img src={IMG.logo} alt="" /><b>WorkmateIQ</b><small>AI interview engine</small></div>
                </div>

                <div className="eco-chips">{ENGINE.map(([Icon, label]) => <span key={label}><Icon size={14} aria-hidden="true" />{label}</span>)}</div>
                {FLOWS.map((f) => <span key={`l-${f.id}`} className="eco-flow-label" style={{ left: `${f.lx}%`, top: `${f.ly}%`, '--c': f.c }}>{f.back ? <ArrowUp size={12} /> : <ArrowDown size={12} />}{f.t}</span>)}
            </div>

            {/* phones: the same story, top to bottom */}
            <div className="eco-mobile">
                <Card s={org} /><div className="eco-down"><span>Roles, templates, invites</span></div>
                <Card s={col} /><div className="eco-down"><span>Drives and cohorts</span></div>
                <div className="eco-hub-m"><img src={IMG.logo} alt="" /><b>WorkmateIQ</b><div>{ENGINE.map(([Icon, l]) => <span key={l}><Icon size={14} aria-hidden="true" />{l}</span>)}</div></div>
                <div className="eco-down up"><span>Interview links, questions</span></div>
                <Card s={cand} /><div className="eco-down up"><span>Scores and feedback flow back to everyone</span></div>
            </div>

            <ol className="eco-steps">{STEPS.map(([n, t, d]) => <li key={n}><span className="eco-n">{n}</span><h4>{t}</h4><p>{d}</p></li>)}</ol>
        </section>
    )
}
