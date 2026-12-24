import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { IMG } from './landingAssets'
import './landing-info.css'

// The public site header, shared by the front page and the ATS Pro page: a floating glass bar with the logo and name large at the
// top of the page, which tightens and turns white once the page is scrolled. On the front page its links jump to sections of the
// page; anywhere else they go back to the front page at that section. ATS Pro sits right after Solutions.
const LINKS = [['about', 'About'], ['product', 'Product'], ['how', 'How it works'], ['who', 'Solutions']]

export default function LandingNav({ home = false }) {
    const [menuOpen, setMenuOpen] = useState(false)
    const [scrolled, setScrolled] = useState(false)
    const { pathname, hash } = useLocation()
    const onAts = pathname.startsWith('/ats-pro')
    const href = (id) => (home ? `#${id}` : `/#${id}`)

    useEffect(() => { setMenuOpen(false) }, [pathname, hash])
    useEffect(() => {
        const on = () => setScrolled(window.scrollY > 24)
        const t = setTimeout(on, 0)
        window.addEventListener('scroll', on, { passive: true })
        return () => { clearTimeout(t); window.removeEventListener('scroll', on) }
    }, [])

    const link = (id, label, onClick) => (home
        ? <a key={id} className="nv-l" href={href(id)} onClick={onClick}>{label}</a>
        : <Link key={id} className="nv-l" to={href(id)} onClick={onClick}>{label}</Link>)
    const brand = (
        <>
            <img className="nv-logo" src={IMG.logo} alt="" />
            <span className="nv-name"><b>WORKMATE <i>IQ</i></b><small>AI interview platform</small></span>
        </>
    )

    return (
        <header className="nv">
            <div className="nv-wrap">
                <div className={`nv-bar${scrolled ? ' is-scrolled' : ''}`}>
                    {home ? <a href="#top" className="nv-brand" aria-label="WorkmateIQ home">{brand}</a> : <Link to="/" className="nv-brand" aria-label="WorkmateIQ home">{brand}</Link>}

                    <nav className="nv-links" aria-label="Main">
                        {LINKS.map(([id, label]) => link(id, label))}
                        <Link to="/ats-pro" className={`nv-ats${onAts ? ' on' : ''}`} aria-current={onAts ? 'page' : undefined}><span>ATS Pro</span><span className="nv-new">New</span></Link>
                        <Link to="/login" className="nv-in">Log in</Link>
                        <Link to="/register" className="nv-cta"><span style={{ position: 'relative', zIndex: 1 }}>Join now</span><span className="arr" style={{ position: 'relative', zIndex: 1 }}>→</span></Link>
                    </nav>

                    <button type="button" className="nv-burger" aria-label={menuOpen ? 'Close menu' : 'Open menu'} aria-expanded={menuOpen} aria-controls="wl-mobile-menu" onClick={() => setMenuOpen((o) => !o)}>
                        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#1F1417" strokeWidth="2" strokeLinecap="round">{menuOpen ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}</svg>
                    </button>
                </div>
                {menuOpen && (
                    <nav id="wl-mobile-menu" className="nv-panel" aria-label="Mobile">
                        {LINKS.map(([id, label]) => link(id, label, () => setMenuOpen(false)))}
                        <Link to="/ats-pro" className="nv-ats">ATS Pro <span className="nv-new">New</span></Link>
                        <Link to="/login">Log in</Link>
                        <Link to="/register" className="nv-cta">Join now →</Link>
                    </nav>
                )}
            </div>
        </header>
    )
}
