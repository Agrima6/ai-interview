import { getOrganizationProfile } from '../api/organization/organizationApi'

// The one place that decides where a signed-in user belongs. Used right after login and when an already
// signed-in visitor lands on a public page (/ or /login), so the two can never disagree.
//
// An org admin who also holds a candidate application is still primarily an org admin: the org identity wins.
export async function resolveWorkspacePath(user) {
    if (!user) return '/login'
    const isOrgAdmin = Boolean(user.tenantId || user.roles?.includes('CLIENT_ADMIN'))
    if (!isOrgAdmin && user.roles?.includes('CANDIDATE')) {
        return user.mustChangePassword ? '/candidate/change-password' : '/candidate/room'
    }
    if (user.mustChangePassword) return '/platform/client/change-password'
    if (!isOrgAdmin) return '/platform/dashboard'
    try {
        const profile = await getOrganizationProfile()
        if (profile?.isTestLab && user.roles?.includes('CANDIDATE')) return '/test-lab'
        if (profile?.type === 'COLLEGE') return '/college/dashboard'
        if (profile?.type === 'CANDIDATE') return '/candidate/dashboard'
        // Internal sandbox: one login, two hats (HR and candidate), chosen on /test-lab
        if (profile?.isTestLab && user.roles?.includes('CANDIDATE')) return '/test-lab'
    } catch { /* fall through to the organization dashboard */ }
    return '/organization/dashboard'
}

// An organization has one workspace for online tests and AI interviews. Colleges still choose between the two.
export async function resolvePostLoginPath(user) {
    const path = await resolveWorkspacePath(user)
    return path === '/college/dashboard' ? '/workspace' : path
}
