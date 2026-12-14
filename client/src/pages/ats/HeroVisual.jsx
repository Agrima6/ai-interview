import { useEffect, useRef } from 'react'
import gsap from 'gsap'
import { Check, X } from 'lucide-react'
import { REDUCED } from './atsUi'

const R = 38
const C = 2 * Math.PI * R
const SKILLS = [['Node.js', 1], ['PostgreSQL', 1], ['Docker', 1], ['AWS', 1], ['Kubernetes', 0], ['Terraform', 0]]
const BARS = [['Skills', 78], ['Title', 100], ['Layout', 96], ['Writing', 88]]

// The hero picture: a resume being scanned, keywords lighting up green or red, and the score settling. Loops quietly.
export default function HeroVisual() {
    const root = useRef(null)
    useEffect(() => {
        const el = root.current
        if (!el) return undefined
        const q = (s) => el.querySelectorAll(s)
        const ring = el.querySelector('[data-ring]'); const num = el.querySelector('[data-num]')
        const setScore = (v) => { ring.style.strokeDashoffset = C * (1 - v / 100); num.textContent = Math.round(v) }
        const kws = [...q('.hv-kw')]
        const fillBars = (on) => q('.hv-track i').forEach((i) => { i.style.width = on ? `${i.dataset.w}%` : '0%' })
        if (REDUCED()) { kws.forEach((k) => k.classList.add(k.dataset.ok === '1' ? 'ok' : 'no')); setScore(87); fillBars(true); q('.hv-chip').forEach((c) => { c.style.opacity = 1 }); return undefined }

        const ctx = gsap.context(() => {
            const paper = el.querySelector('.hv-paper'); const beam = el.querySelector('.hv-beam')
            const h = paper.offsetHeight
            const tl = gsap.timeline({ repeat: -1, repeatDelay: 2.2, onRepeat: () => { kws.forEach((k) => k.classList.remove('ok', 'no')); setScore(0); fillBars(false) } })
            const score = { v: 0 }
            setScore(0)
            tl.set(beam, { y: -90, opacity: 1 })
            tl.set(q('.hv-chip'), { opacity: 0, y: 16 }, 0)
            tl.to(beam, { y: h, duration: 3.4, ease: 'power1.inOut' }, 0.4)
            kws.forEach((k) => { const at = 0.4 + (k.offsetTop / h) * 3.4 + 0.15; tl.call(() => k.classList.add(k.dataset.ok === '1' ? 'ok' : 'no'), null, at) })
            tl.to(beam, { opacity: 0, duration: 0.4 }, 3.8)
            tl.to(score, { v: 87, duration: 2.4, ease: 'power3.out', onUpdate: () => setScore(score.v) }, 1.6)
            tl.call(() => fillBars(true), null, 2.0)
            tl.to(q('.hv-chip'), { opacity: 1, y: 0, duration: 0.7, stagger: 0.35, ease: 'back.out(1.6)' }, 3.0)
            tl.to(q('.hv-chip'), { opacity: 0, y: -10, duration: 0.5, stagger: 0.1 }, 8.6)
            tl.to(score, { v: 0, duration: 0.6, ease: 'power2.in', onUpdate: () => setScore(score.v) }, 8.9)
            tl.call(() => fillBars(false), null, 8.9)
            tl.to({}, { duration: 0.4 })
        }, el)
        return () => ctx.revert()
    }, [])

    return (
        <div className="hv" ref={root} aria-hidden="true">
            <div className="hv-paper">
                <div className="hv-name" /><div className="hv-sub" />
                <div className="hv-h">SKILLS</div>
                <div className="hv-line">{SKILLS.slice(0, 3).map(([n, ok]) => <span key={n} className="hv-kw" data-ok={ok}>{n}</span>)}</div>
                <div className="hv-h">EXPERIENCE</div>
                <div className="hv-line"><span className="hv-bar" style={{ width: '58%' }} /><span className="hv-bar" style={{ width: '22%' }} /></div>
                <div className="hv-line"><span className="hv-bar" style={{ width: '90%' }} /></div>
                <div className="hv-line"><span className="hv-kw" data-ok="1">AWS</span><span className="hv-bar" style={{ width: '50%' }} /></div>
                <div className="hv-line"><span className="hv-bar" style={{ width: '82%' }} /></div>
                <div className="hv-line"><span className="hv-kw" data-ok="0">Kubernetes</span><span className="hv-kw" data-ok="0">Terraform</span></div>
                <div className="hv-h">EDUCATION</div>
                <div className="hv-line"><span className="hv-bar" style={{ width: '64%' }} /></div>
                <div className="hv-line"><span className="hv-bar" style={{ width: '40%' }} /></div>
                <div className="hv-beam" />
            </div>

            <div className="hv-score hv-float">
                <div className="hv-ring">
                    <svg width="96" height="96" viewBox="0 0 96 96"><circle cx="48" cy="48" r={R} fill="none" stroke="#F3E8EB" strokeWidth="9" /><circle data-ring cx="48" cy="48" r={R} fill="none" stroke="#0F8A6B" strokeWidth="9" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C} /></svg>
                    <b data-num>0</b>
                </div>
                <div className="hv-mini">{BARS.map(([n, v]) => <div key={n}><span>{n}</span><span className="hv-track"><i data-w={v} style={{ transition: 'width 1s cubic-bezier(.2,.8,.2,1)' }} /></span></div>)}</div>
            </div>

            <div className="hv-chip" style={{ top: 0, right: '6%' }}><Check size={16} color="#0F8A6B" />Parsed cleanly: one column</div>
            <div className="hv-chip" style={{ top: '46%', left: '-3%' }}><X size={16} color="#D93A52" />Kubernetes not found</div>
            <div className="hv-chip" style={{ bottom: 0, left: '12%' }}><span style={{ color: '#0F8A6B', fontWeight: 800 }}>+8 pts</span>Add it to a bullet</div>
        </div>
    )
}
