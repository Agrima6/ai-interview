import { useEffect, useRef, useState } from 'react'

export const REDUCED = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

// one colour for a score, used by the ring, the bars and the verdict, so the same number always looks the same
export const toneFor = (score) => (score >= 85 ? { c: '#0F8A6B', bg: '#E8F6F1' } : score >= 70 ? { c: '#2F9E6E', bg: '#EAF7F0' } : score >= 55 ? { c: '#C27A06', bg: '#FFF4DC' } : score >= 40 ? { c: '#E0662B', bg: '#FFEBDD' } : { c: '#D93A52', bg: '#FDECEF' })

/** Counts from 0 up to `target` once `run` is true. Returns the number to show. */
export function useCountUp(target, { run = true, ms = 1400 } = {}) {
    const [n, setN] = useState(REDUCED() ? target : 0)
    useEffect(() => {
        if (!run) return undefined
        if (REDUCED()) { setN(target); return undefined }
        let raf; const t0 = performance.now()
        const tick = (t) => {
            const p = Math.min(1, (t - t0) / ms)
            setN(Math.round(target * (1 - (1 - p) ** 3)))
            if (p < 1) raf = requestAnimationFrame(tick)
        }
        raf = requestAnimationFrame(tick)
        return () => cancelAnimationFrame(raf)
    }, [target, run, ms])
    return n
}

/** A ring that fills to `value` out of 100. */
export function ScoreRing({ value, size = 190, stroke = 14, label = 'out of 100', color, big = 54 }) {
    const [go, setGo] = useState(false)
    useEffect(() => { const id = requestAnimationFrame(() => setGo(true)); return () => cancelAnimationFrame(id) }, [])
    const r = (size - stroke) / 2; const c = 2 * Math.PI * r
    const tone = color || toneFor(value).c
    const shown = useCountUp(value, { run: go })
    return (
        <div className="atring" style={{ width: size, height: size }} role="img" aria-label={`Score ${value} out of 100`}>
            <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
                <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#F3E8EB" strokeWidth={stroke} />
                <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={tone} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c}
                    strokeDashoffset={go ? c * (1 - value / 100) : c} style={{ transition: 'stroke-dashoffset 1.5s cubic-bezier(.2,.8,.2,1)' }} />
            </svg>
            <div className="atring-in"><b style={{ fontSize: big, color: tone }}>{shown}</b><small>{label}</small></div>
        </div>
    )
}

export function Bar({ label, value, hint }) {
    const [go, setGo] = useState(false)
    useEffect(() => { const id = setTimeout(() => setGo(true), 120); return () => clearTimeout(id) }, [])
    const tone = toneFor(value)
    return (
        <div className="bar" title={hint}>
            <div className="bar-h"><span>{label}</span><span style={{ color: tone.c }}>{value}</span></div>
            <div className="bar-t"><i style={{ width: go ? `${value}%` : 0, background: tone.c }} /></div>
        </div>
    )
}

/** Fades elements marked data-rv up as they scroll into view. Everything stays visible if motion is reduced or the script fails. */
export function useScrollReveal(rootRef, deps = []) {
    useEffect(() => {
        const root = rootRef.current
        if (!root) return undefined
        const els = [...root.querySelectorAll('[data-rv]')]
        root.classList.add('rv-ready')
        if (REDUCED() || !('IntersectionObserver' in window)) { els.forEach((e) => { e.style.opacity = 1; e.style.transform = 'none' }); return undefined }
        const io = new IntersectionObserver((entries) => {
            entries.forEach((en) => {
                if (!en.isIntersecting) return
                const el = en.target; const delay = Number(el.dataset.rv) || 0
                el.animate([{ opacity: 0, transform: 'translateY(28px)' }, { opacity: 1, transform: 'none' }], { duration: 800, delay, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' })
                io.unobserve(el)
            })
        }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' })
        els.forEach((e) => io.observe(e))
        return () => { io.disconnect(); root.classList.remove('rv-ready') }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, deps)
}
