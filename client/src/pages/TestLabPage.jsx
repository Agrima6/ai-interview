import React from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Building2, UserRound, ArrowRight, FlaskConical, LogOut } from 'lucide-react'
import { useAuth } from '../hooks/useAuth.jsx'
import { useTestLabInfo } from '../components/TestLabSwitcher'
import logo from '../assets/logo.webp'

const CHOICES = [
    { to: '/organization/dashboard', icon: Building2, title: 'Act as HR', text: 'The full recruiter platform: create drives, add candidates, activate rounds, read reports.' },
    { to: '/candidate/room', icon: UserRound, title: 'Act as Candidate', text: 'The candidate portal: open your interview, talk to the AI interviewer, then read your evaluation report.' },
]

const COLLEGE_CHOICES = [
    { to: '/college/company-drives', icon: Building2, title: 'Act as College', text: 'Placement-cell view: pick one of 30 company drives, edit its questions, choose year / semester / branch and the students, then read the results.' },
    { to: '/candidate/room', icon: UserRound, title: 'Act as Student', text: 'The student portal: open your campus interview, talk to the AI interviewer, then read your evaluation report.' },
]

// Internal sandbox landing: one login, two hats. A floating switcher keeps both one click away on every page.
export default function TestLabPage() {
    const { logout } = useAuth()
    const { type } = useTestLabInfo()
    const college = type === 'COLLEGE'
    const navigate = useNavigate()
    return (
        <div className='min-h-screen bg-bg flex flex-col'>
            <header className='h-16 px-5 sm:px-8 flex items-center justify-between'>
                <span className='flex items-center gap-2.5'><img src={logo} alt='' className='w-8 h-8 rounded-full' /><span className='font-display text-[16px] font-bold text-ink'>WorkmateIQ</span></span>
                <button onClick={async () => { await logout(); navigate('/') }} className='inline-flex items-center gap-2 min-h-[40px] px-3 rounded-xl text-[13.5px] font-medium text-text-secondary hover:text-ink'><LogOut size={15} /> Sign out</button>
            </header>
            <main className='flex-1 flex flex-col items-center justify-center px-4 py-8'>
                <p className='inline-flex items-center gap-1.5 text-[12.5px] font-semibold tracking-wide uppercase text-accent'><FlaskConical size={14} /> Internal test lab</p>
                <h1 className='font-display text-[28px] sm:text-[34px] font-bold text-ink text-center mt-2'>Who do you want to be?</h1>
                <p className='text-[14.5px] text-text-secondary text-center mt-2 mb-8 max-w-md'>Nothing here is real: no billing, no real candidates. Switch between the two any time from the bar at the bottom left.</p>
                <div className='grid sm:grid-cols-2 gap-4 sm:gap-6 w-full max-w-[760px]'>
                    {(college ? COLLEGE_CHOICES : CHOICES).map((c) => (
                        <Link key={c.to} to={c.to} className='group block rounded-3xl border border-line bg-card p-6 no-underline shadow-sm hover:shadow-md hover:border-accent transition'>
                            <span className='w-12 h-12 rounded-2xl bg-accent/10 text-accent flex items-center justify-center mb-4'><c.icon size={24} /></span>
                            <h2 className='font-display text-[20px] font-bold text-ink'>{c.title}</h2>
                            <p className='text-[13.5px] leading-relaxed text-text-secondary mt-1.5'>{c.text}</p>
                            <span className='mt-5 inline-flex items-center gap-2 text-[14px] font-semibold text-accent'>Continue <ArrowRight size={16} /></span>
                        </Link>
                    ))}
                </div>
            </main>
        </div>
    )
}
