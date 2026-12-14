import { useEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { Check, X } from 'lucide-react'

gsap.registerPlugin(ScrollTrigger)

const STEPS = [
    { t: 'It reads your resume', d: 'The file is turned into text and split into sections by their headings. Your name, contact details, jobs, dates, education and skills are pulled into fields, the way a recruiter system stores them.' },
    { t: 'It reads the job', d: 'Skills in the job description are sorted by how firmly they are asked for: required, part of the duties, or nice to have. Years of experience, level and degree are noted. Company boilerplate is ignored.' },
    { t: 'It matches what you show', d: 'Each skill is looked for under every name people use for it. A skill used in a job or project counts fully, one only in a list counts less, and a close cousin counts partly.' },
    { t: 'It scores and orders the fixes', d: 'Skills, title, experience, layout, writing and completeness are combined into one score. Every point is explained, and each fix shows what it is worth.' },
]

const Scene1 = () => (
    <>
        <div className="sc-h">Step 1 - parse</div>
        <div className="sc-doc"><b>Rohan Mehta</b>rohan.mehta@example.com | +91 98765 43210<br /><br /><b style={{ fontSize: 11, color: '#A3123A', letterSpacing: '.1em' }}>WORK EXPERIENCE</b>Senior Software Engineer, Finlytics<br />Mar 2021 - Present<br />- Designed 12 REST APIs in Node.js...<br />- Cut PostgreSQL query time by 45%...</div>
        <div className="sc-fields">{[['Name', 'Rohan Mehta'], ['Email', 'rohan.mehta@example.com'], ['Experience', '6 years'], ['Latest title', 'Senior Software Engineer'], ['Skills found', 'Node.js, PostgreSQL, Docker']].map(([k, v], i) => <div key={k} className="sc-field" style={{ transitionDelay: `${0.25 + i * 0.18}s` }}><small>{k}</small><span>{v}</span></div>)}</div>
    </>
)
const Scene2 = () => (
    <>
        <div className="sc-h">Step 2 - read the job</div>
        <div className="sc-jd">
            <div className="tier r"><em>Required</em>Node.js, TypeScript, PostgreSQL, Docker</div>
            <div className="tier r"><em>Required</em>5+ years of experience, Bachelor's degree</div>
            <div className="tier p"><em>Preferred</em>Kubernetes, Terraform, Kafka</div>
            <div className="tier i"><em>Ignored</em>"We offer health insurance and free lunch"</div>
        </div>
        <div style={{ marginTop: 22, color: '#C9B9BF', fontSize: 14.5 }}>Senior level, backend. Required skills weigh most; benefits and company blurb are not read for skills.</div>
    </>
)
const Scene3 = () => (
    <>
        <div className="sc-h">Step 3 - match</div>
        <div className="sc-match">
            <div className="sc-col">{['Node.js', 'PostgreSQL', 'Docker', 'AWS'].map((s) => <span key={s} className="sc-pill ok">{s}</span>)}</div>
            <svg className="sc-lines" viewBox="0 0 70 218" aria-hidden="true">{[22, 76, 130].map((y, i) => <path key={y} d={`M2 ${y} L68 ${y}`} style={{ transitionDelay: `${i * 0.18}s` }} />)}</svg>
            <div className="sc-col">{[['Node.js', 'ok'], ['PostgreSQL', 'ok'], ['Docker', 'ok'], ['Kubernetes', 'no']].map(([s, c]) => <span key={s} className={`sc-pill ${c}`}>{s}</span>)}</div>
        </div>
        <div style={{ marginTop: 24, display: 'flex', gap: 16, color: '#C9B9BF', fontSize: 14 }}><span><Check size={14} style={{ verticalAlign: '-2px', color: '#7FE0C0' }} /> shown in your jobs</span><span><X size={14} style={{ verticalAlign: '-2px', color: '#FF8A9B' }} /> not found</span></div>
    </>
)
const Scene4 = () => (
    <>
        <div className="sc-h">Step 4 - score</div>
        <div className="sc-score">
            <svg width="150" height="150" viewBox="0 0 150 150" aria-hidden="true"><circle cx="75" cy="75" r="62" fill="none" stroke="rgba(255,255,255,.1)" strokeWidth="13" /><circle cx="75" cy="75" r="62" fill="none" stroke="#7FE0C0" strokeWidth="13" strokeLinecap="round" strokeDasharray="390" strokeDashoffset="52" transform="rotate(-90 75 75)" /><text x="75" y="86" textAnchor="middle" fill="#fff" fontSize="42" fontWeight="800">87</text></svg>
            <div className="sc-list">{[['Add "Kubernetes" to a bullet', '+4 pts'], ['Put numbers in 3 bullets', '+3 pts'], ['Use one column', '+2 pts']].map(([t, g]) => <div key={t} className="sc-li">{t}<b>{g}</b></div>)}</div>
        </div>
    </>
)
const SCENES = [Scene1, Scene2, Scene3, Scene4]

export default function HowItWorks() {
    const section = useRef(null); const pin = useRef(null); const bar = useRef(null)
    const [active, setActive] = useState(0)

    useEffect(() => {
        const mm = gsap.matchMedia()
        mm.add('(min-width: 1041px) and (prefers-reduced-motion: no-preference)', () => {
            const st = ScrollTrigger.create({
                trigger: pin.current, start: 'top top', end: '+=300%', pin: true, scrub: 0.4, anticipatePin: 1,
                onUpdate: (self) => { setActive(Math.min(SCENES.length - 1, Math.floor(self.progress * SCENES.length))); if (bar.current) bar.current.style.width = `${self.progress * 100}%` },
            })
            return () => st.kill()
        })
        mm.add('(max-width: 1040px), (prefers-reduced-motion: reduce)', () => {
            const id = setInterval(() => setActive((a) => (a + 1) % SCENES.length), 4800)
            return () => clearInterval(id)
        })
        // The checker above grows and shrinks (results appear, tabs change), which moves everything below it, so the pin is measured again.
        const above = document.getElementById('checker')
        let timer
        const ro = above && 'ResizeObserver' in window ? new ResizeObserver(() => { clearTimeout(timer); timer = setTimeout(() => ScrollTrigger.refresh(), 180) }) : null
        ro?.observe(above)
        return () => { clearTimeout(timer); ro?.disconnect(); mm.revert() }
    }, [])

    return (
        <section id="how" className="how" ref={section} aria-label="How the ATS score works">
            <div className="how-pin" ref={pin}>
                <div className="at-wrap how-grid">
                    <div>
                        <span className="at-eyebrow" style={{ background: 'rgba(255,255,255,.08)', borderColor: 'rgba(255,255,255,.14)', color: '#fff' }}><b>How it works</b>Nothing hidden</span>
                        <h2 className="at-h2" style={{ marginTop: 22, color: '#fff' }}>From file to score, <span className="gt">step by step.</span></h2>
                        <p className="at-lead" style={{ marginTop: 16 }}>Every number in your report traces back to something we read in your resume or in the job.</p>
                        <ol className="how-steps">
                            {STEPS.map((s, i) => (
                                <li key={s.t} className={`how-step${i === active ? ' on' : ''}`} onClick={() => setActive(i)}>
                                    <i>{i + 1}</i><div><h3>{s.t}</h3><p>{s.d}</p></div>
                                </li>
                            ))}
                        </ol>
                        <div className="how-progress" aria-hidden="true"><i ref={bar} /></div>
                    </div>
                    <div className="how-stage" aria-live="polite">
                        {SCENES.map((S, i) => <div key={i} className={`scene${i === active ? ' on' : ''}`} aria-hidden={i !== active}><S /></div>)}
                    </div>
                </div>
            </div>
        </section>
    )
}
