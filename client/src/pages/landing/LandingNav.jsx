import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ChevronDown, FileSearch, Gauge, HelpCircle } from 'lucide-react'
import { IMG } from './landingAssets'

// The public site header, shared by the front page and the ATS Pro page. On the front page its links jump to sections of the
// page; anywhere else they go back to the front page at that section.
const ATS_MENU = [
    { to: '/ats-pro#checker', icon: FileSearch, title: 'ATS Resume Checker', desc: 'Score your resume against any job description' },
    { to: '/ats-pro#how', icon: Gauge, title: 'How the score works', desc: 'What is read, matched and scored' },
    { to: '/ats-pro#faq', icon: HelpCircle, title: 'ATS questions', desc: 'Myths, tips and straight answers' },
]
const LINKS = [['about', 'About'], ['product', 'Product'], ['how', 'How it works'], ['who', 'Solutions']]

export default function LandingNav({ home = false }) {
    const [menuOpen, setMenuOpen] = useState(false)
    const [atsOpen, setAtsOpen] = useState(false)
    const wrap = useRef(null)
    const { pathname, hash } = useLocation()
    const onAts = pathname.startsWith('/ats-pro')
    const href = (id) => (home ? `#${id}` : `/#${id}`)

    useEffect(() => { setAtsOpen(false); setMenuOpen(false) }, [pathname, hash])
    useEffect(() => {
        if (!atsOpen) return undefined
        const away = (e) => { if (!wrap.current?.contains(e.target)) setAtsOpen(false) }
        const esc = (e) => { if (e.key === 'Escape') setAtsOpen(false) }
        document.addEventListener('mousedown', away)
        document.addEventListener('keydown', esc)
        return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc) }
    }, [atsOpen])

    const link = (id, label) => (home ? <a key={id} className="navlink" href={href(id)}>{label}</a> : <Link key={id} className="navlink" to={href(id)}>{label}</Link>)

    return (
        <header style={{ position: 'sticky', top: 0, zIndex: 60, background: 'rgba(255,255,255,0.82)', backdropFilter: 'blur(16px)', WebkitBackdropFilter: 'blur(16px)', borderBottom: '1px solid #F3E8EB' }}>
            <div className="prog" style={{ position: 'absolute', left: 0, right: 0, bottom: -1, height: 2, background: 'linear-gradient(90deg, #A3123A, #E94B6A, #FF9466)', transformOrigin: 'left', transform: 'scaleX(0)' }} />
            <div className="pad" style={{ maxWidth: 1320, margin: '0 auto', padding: '12px 40px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 24 }}>
                {home
                    ? <a href="#top" style={{ display: 'flex', alignItems: 'center', gap: 10, textDecoration: 'none', color: '#1F1417', minHeight: 44 }}><img src={IMG.logo} alt="" style={{ width: 38, height: 38, borderRadius: '50%' }} /><span style={{ fontWeight: 700, fontSize: 20, letterSpacing: '-0.02em' }}>WorkmateIQ</span></a>
                    : <Link to="/" style={{ display: 'flex', alignItems: 'center', gap: 10, textDecoration: 'none', color: '#1F1417', minHeight: 44 }}><img src={IMG.logo} alt="" style={{ width: 38, height: 38, borderRadius: '50%' }} /><span style={{ fontWeight: 700, fontSize: 20, letterSpacing: '-0.02em' }}>WorkmateIQ</span></Link>}

                <nav className="navmid" aria-label="Main" style={{ display: 'flex', gap: 28, fontSize: 15, alignItems: 'center' }}>
                    {link(LINKS[0][0], LINKS[0][1])}
                    <div className="atsnav" ref={wrap}>
                        <button type="button" className={`atsbtn${onAts ? ' on' : ''}`} aria-haspopup="true" aria-expanded={atsOpen} onClick={() => setAtsOpen((o) => !o)}>
                            <span>ATS Pro</span><span className="atsnew">New</span><ChevronDown size={15} aria-hidden="true" className="atschev" />
                        </button>
                        {atsOpen && (
                            <div className="atsmenu" role="menu" aria-label="ATS Pro">
                                {ATS_MENU.map(({ to, icon: Icon, title, desc }) => (
                                    <Link key={to} to={to} role="menuitem" className="atsitem" onClick={() => setAtsOpen(false)}>
                                        <span className="atsico"><Icon size={18} aria-hidden="true" /></span>
                                        <span><strong>{title}</strong><small>{desc}</small></span>
                                    </Link>
                                ))}
                            </div>
                        )}
                    </div>
                    {LINKS.slice(1).map(([id, label]) => link(id, label))}
                </nav>

                <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                    <Link to="/login" className="hidesm" style={{ textDecoration: 'none', fontSize: 15, fontWeight: 500, color: '#1F1417', padding: '11px 14px', minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>Log in</Link>
                    <Link to="/register" className="btn gb hidesm" style={{ textDecoration: 'none', fontSize: 15, fontWeight: 600, padding: '11px 20px', minHeight: 44, display: 'inline-flex', alignItems: 'center', gap: 8, color: '#FFFFFF', borderRadius: 999 }}>
                        Join now <span className="arr">→</span>
                    </Link>
                    <button type="button" className="mbtn" aria-label={menuOpen ? 'Close menu' : 'Open menu'} aria-expanded={menuOpen} aria-controls="wl-mobile-menu" onClick={() => setMenuOpen((o) => !o)}>
                        <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1F1417" strokeWidth="2" strokeLinecap="round">{menuOpen ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}</svg>
                    </button>
                </div>
            </div>
            {menuOpen && (
                <nav id="wl-mobile-menu" className="mpanel" aria-label="Mobile">
                    {home ? <a href="#about" onClick={() => setMenuOpen(false)}>About</a> : <Link to="/#about">About</Link>}
                    <Link to="/ats-pro" className="mats">ATS Pro <span className="atsnew">New</span></Link>
                    {LINKS.slice(1).map(([id, label]) => (home ? <a key={id} href={`#${id}`} onClick={() => setMenuOpen(false)}>{label}</a> : <Link key={id} to={`/#${id}`}>{label}</Link>))}
                    <Link to="/login">Log in</Link>
                    <Link to="/register">Join now</Link>
                </nav>
            )}
        </header>
    )
}
