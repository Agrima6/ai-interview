import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { ArrowRight, Lock, ShieldCheck, Zap } from 'lucide-react'
import '../landing/landing-fonts.css'
import '../landing/landing.css'
import './ats.css'
import LandingNav from '../landing/LandingNav'
import CheckerSection from './CheckerSection'
import HeroVisual from './HeroVisual'
import HowItWorks from './HowItWorks'
import { CheckBento, CtaBand, Faq, Foot, Marquee, Truths } from './Sections'
import { REDUCED, useScrollReveal } from './atsUi'

gsap.registerPlugin(ScrollTrigger)

// ATS Pro: a free resume checker. The marketing page and the working tool live together, so the page that explains it is the page that does it.
export default function ATSProPage() {
    const root = useRef(null)
    const { hash } = useLocation()
    useScrollReveal(root)

    useEffect(() => {
        const prev = document.title
        document.title = 'ATS Pro: free ATS resume checker | WorkmateIQ'
        let meta = document.querySelector('meta[name="description"]'); const had = !!meta; const old = meta?.getAttribute('content')
        if (!meta) { meta = document.createElement('meta'); meta.name = 'description'; document.head.appendChild(meta) }
        meta.setAttribute('content', 'Check your resume against any job description. See the keywords you are missing, layout problems that break applicant tracking systems, and what to fix first. Free, private, no sign-up.')
        return () => { document.title = prev; if (had) meta.setAttribute('content', old ?? ''); else meta.remove() }
    }, [])

    useEffect(() => {
        const id = decodeURIComponent((hash || '').slice(1))
        if (!id) { window.scrollTo(0, 0); return undefined }
        const t = setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: REDUCED() ? 'auto' : 'smooth', block: 'start' }), 120)
        return () => clearTimeout(t)
    }, [hash])

    // the soft colour blobs drift against the scroll
    useEffect(() => {
        if (REDUCED()) return undefined
        const ctx = gsap.context(() => {
            gsap.to('.at-glow.a', { y: 120, ease: 'none', scrollTrigger: { trigger: '.at-hero', start: 'top top', end: 'bottom top', scrub: true } })
            gsap.to('.at-glow.b', { y: -90, ease: 'none', scrollTrigger: { trigger: '.at-hero', start: 'top top', end: 'bottom top', scrub: true } })
        }, root)
        return () => ctx.revert()
    }, [])

    return (
        <div ref={root} className="wiq-landing wiq-ats">
            <LandingNav />
            <main>
                <section className="at-hero" aria-labelledby="ats-h1">
                    <div aria-hidden="true" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
                        <div className="at-glow a" style={{ width: 560, height: 560, background: '#FFD6DF', right: -120, top: -140, opacity: 0.9 }} />
                        <div className="at-glow b" style={{ width: 460, height: 460, background: '#FFE3D2', left: -160, bottom: -120, opacity: 0.8 }} />
                        <div className="at-dots" />
                    </div>
                    <div className="at-wrap at-hero-in">
                        <div>
                            <div className="at-eyebrow at-up"><b>New</b>ATS Pro: free resume checker</div>
                            <h1 id="ats-h1" className="at-h1 at-up at-u1">See your resume the way an <span className="gt">ATS</span> does.</h1>
                            <p className="at-lead at-up at-u2">Upload your resume and a job description. In seconds you get a match score, the exact skills you are missing, layout problems that confuse parsers, and what to fix first.</p>
                            <div className="at-cta at-up at-u3">
                                <a href="#checker" className="at-btn" onClick={(e) => { e.preventDefault(); document.getElementById('checker')?.scrollIntoView({ behavior: REDUCED() ? 'auto' : 'smooth' }) }}>Check my resume <ArrowRight size={18} aria-hidden="true" /></a>
                                <a href="#how" className="at-ghost" onClick={(e) => { e.preventDefault(); document.getElementById('how')?.scrollIntoView({ behavior: REDUCED() ? 'auto' : 'smooth' }) }}>How the score works</a>
                            </div>
                            <div className="at-trust at-up at-u4"><span><Lock size={17} aria-hidden="true" />Stays in your browser</span><span><Zap size={17} aria-hidden="true" />Results in seconds</span><span><ShieldCheck size={17} aria-hidden="true" />Every point explained</span></div>
                        </div>
                        <HeroVisual />
                    </div>
                </section>

                <Marquee />

                <section id="checker" className="at-sec at-check" aria-labelledby="checker-h">
                    <div className="at-wrap">
                        <div className="at-center" data-rv="0">
                            <span className="at-eyebrow"><b>Free</b>No sign-up, no upload</span>
                            <h2 id="checker-h" className="at-h2" style={{ marginTop: 22 }}>Check your resume <span className="gt">against the job.</span></h2>
                            <p className="at-lead">Add your resume and paste the job description. The match is only as good as the posting you compare with, so use the real one.</p>
                        </div>
                        <CheckerSection />
                    </div>
                </section>

                <HowItWorks />
                <CheckBento />
                <Truths />
                <Faq />
                <CtaBand />
            </main>
            <Foot />
        </div>
    )
}
