import React, { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Building2, UserRound, FlaskConical } from 'lucide-react'
import { useAuth } from '../hooks/useAuth.jsx'
import { getOrganizationProfile } from '../api/organization/organizationApi'

/** Is this signed-in user the internal sandbox login (HR + candidate in the test-lab organization)? */
export function useTestLabInfo() {
    const { user, status } = useAuth()
    const [isLab, setIsLab] = useState(false)
    const [type, setType] = useState('')
    const eligible = status === 'authenticated' && user?.roles?.includes('CLIENT_ADMIN') && user?.roles?.includes('CANDIDATE')
    useEffect(() => {
        let off = false
        if (!eligible) { setIsLab(false); return undefined }
        getOrganizationProfile().then((p) => { if (!off) { setIsLab(Boolean(p?.isTestLab)); setType(p?.type || '') } }).catch(() => { if (!off) setIsLab(false) })
        return () => { off = true }
    }, [eligible, user?.tenantId])
    return { isLab, type }
}

export const useIsTestLab = () => useTestLabInfo().isLab

/** Floating switch between the two hats, shown on every page for the sandbox login only. */
export default function TestLabSwitcher() {
    const { isLab, type } = useTestLabInfo()
    const { pathname } = useLocation()
    const navigate = useNavigate()
    if (!isLab || pathname === '/test-lab') return null
    const asCandidate = pathname.startsWith('/candidate')
    const Btn = ({ active, onClick, icon: Icon, children }) => (
        <button type='button' onClick={onClick} aria-pressed={active}
            className={`inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-full text-[12.5px] font-semibold transition-colors ${active ? 'bg-accent text-white' : 'text-ink hover:bg-black/[0.06]'}`}>
            <Icon size={14} /> {children}
        </button>
    )
    return (
        <div className='fixed bottom-4 left-4 flex items-center gap-1 p-1 rounded-full border border-line bg-card shadow-lg' style={{ zIndex: 450 }} role='group' aria-label='Test lab: switch role'>
            <span className='inline-flex items-center gap-1 pl-3 pr-1 text-[11px] font-bold uppercase tracking-wider text-text-secondary'><FlaskConical size={12} /> Test lab</span>
            <Btn active={!asCandidate} onClick={() => navigate(type === 'COLLEGE' ? '/college/company-drives' : '/organization/dashboard')} icon={Building2}>{type === 'COLLEGE' ? 'College' : 'HR'}</Btn>
            <Btn active={asCandidate} onClick={() => navigate('/candidate/room')} icon={UserRound}>{type === 'COLLEGE' ? 'Student' : 'Candidate'}</Btn>
        </div>
    )
}
