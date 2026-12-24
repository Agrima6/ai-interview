import client, { apiGet, apiGetList, apiPost, apiPatch, apiPut, apiDelete, resolveAssetUrl } from "../client"

export const getOrganizationProfile = () => apiGet("/api/v1/organizations/me")

// Branding updates
export const updateOrganizationBranding = (payload) => apiPatch("/api/v1/organizations/me/branding", payload)

// Interview Drives & Round Management APIs
export const listInterviewDrives = (params) => apiGetList("/api/v1/drives", params)
export const createInterviewDrive = (payload) => apiPost("/api/v1/drives", payload)
export const getInterviewDriveById = (id) => apiGet(`/api/v1/drives/${id}`)
export const addCandidatesToDrive = (driveId, candidates, roundNumber = 1) => apiPost(`/api/v1/drives/${driveId}/candidates`, { candidates, roundNumber })
// Public/unauthenticated - what a candidate sees when they open their invite link.
export const getPublicDrive = (link) => apiGet(`/api/v1/drives/public/${link}`)
// Public/unauthenticated self-service application - multipart because it carries the resume file.
export const applyToDrive = (link, formData) => apiPost(`/api/v1/drives/public/${link}/apply`, formData)
// Public/unauthenticated - whatever HR already filled in for this email (bulk import, etc), so the apply form can lock those fields instead of asking the candidate to retype them.
export const getApplicationPrefill = (link, email, token) => apiGet(`/api/v1/drives/public/${link}/prefill`, { email, token })
// Authenticated (CANDIDATE role) - the signed-in candidate's own scheduled interviews, across every drive/round they applied to.
export const getTestLabReport = (driveId, roundNumber) => apiGet(`/api/v1/candidate/me/interviews/${driveId}/rounds/${roundNumber}/test-report`)
export const createTestLabInterview = (payload) => apiPost("/api/v1/candidate/me/test-lab/interviews", payload)
export const createCollegeLabDrive = (payload) => apiPost("/api/v1/drives/college-lab", payload)
export const getMyInterviews = () => apiGet("/api/v1/candidate/me/interviews")
// The interview languages the interviewer's voice can speak right now (candidates are only offered these).
export const getInterviewLanguages = () => apiGet("/api/v1/candidate/me/interview-languages")
// Authenticated (CANDIDATE role) - completes application (resume + slot) directly from the portal
export const submitCandidateApplication = (driveId, roundNumber, formData) =>
    apiPost(`/api/v1/candidate/me/interviews/${driveId}/rounds/${roundNumber}/apply`, formData)
// Authenticated (CANDIDATE role) - proctoring event reporting + end-of-attempt marker for the candidate's own interview room.
// Authenticated (CANDIDATE role) - move the interview slot; the server refuses within 30 minutes of the current slot.
export const rescheduleCandidateSlot = (driveId, roundNumber, newSlot) =>
    apiPatch(`/api/v1/candidate/me/interviews/${driveId}/rounds/${roundNumber}/reschedule`, { newSlot })
export const reportInterviewViolation = (driveId, roundNumber, reason, snapshot, screenSnapshot) =>
    apiPost(`/api/v1/candidate/me/interviews/${driveId}/rounds/${roundNumber}/violations`, { reason, snapshot, screenSnapshot })
export const completeInterview = (driveId, roundNumber) =>
    apiPost(`/api/v1/candidate/me/interviews/${driveId}/rounds/${roundNumber}/complete`)
// Authenticated (CANDIDATE role) - bridges into the AI-interview agent: starts/resumes the agent-side interview and returns a LiveKit room + token to join directly.
export const startAgentInterview = (driveId, roundNumber, language) =>
    apiPost(`/api/v1/candidate/me/interviews/${driveId}/rounds/${roundNumber}/agent-session`, language ? { language } : undefined)
export const completeAgentInterview = (driveId, roundNumber) =>
    apiPost(`/api/v1/candidate/me/interviews/${driveId}/rounds/${roundNumber}/agent-complete`)
// Authenticated (CANDIDATE role) - uploads the candidate's own camera/mic recording of the session, captured client-side by MediaRecorder.
export const uploadInterviewRecording = (driveId, roundNumber, blob) => {
    const formData = new FormData()
    formData.append('recording', blob, 'interview.webm')
    return apiPost(`/api/v1/candidate/me/interviews/${driveId}/rounds/${roundNumber}/recording`, formData)
}
// Chunked in-session recording: one slice, then finalize. The server de-duplicates by recordingId + index.
export const uploadRecordingChunk = (driveId, roundNumber, { recordingId, index, blob, mimeType }) => {
    const formData = new FormData()
    formData.append('recordingId', recordingId)
    formData.append('index', String(index))
    formData.append('mimeType', mimeType)
    // Always label the slice with the recorder's own type: a slice that goes out as text/plain or untyped used to be rejected.
    const baseType = String(mimeType || '').split(';')[0].trim() || 'video/webm'
    formData.append('chunk', new Blob([blob], { type: baseType }), `part-${index}.${baseType.includes('mp4') ? 'mp4' : 'webm'}`)
    return apiPost(`/api/v1/candidate/me/interviews/${driveId}/rounds/${roundNumber}/recording/chunk`, formData)
}
export const finalizeInterviewRecording = (driveId, roundNumber, payload) =>
    apiPost(`/api/v1/candidate/me/interviews/${driveId}/rounds/${roundNumber}/recording/finalize`, payload)
// Authenticated (HR) - what is actually stored for a candidate (overall state + each capture segment).
export const getCandidateRecordingManifest = (driveId, roundNumber, candidateId) =>
    apiGet(`/api/v1/drives/${driveId}/rounds/${roundNumber}/candidates/${candidateId}/recording/manifest`)
// Authenticated (HR) - the candidate's full interview recording, played inline (not downloaded) via a blob URL, same auth pattern as downloadCandidateResume.
// Authenticated (HR) - a short-lived streaming link for a recording, so the <video> element can seek and start at once instead
// of the whole file being downloaded first.
export const getCandidateRecordingStreamUrl = async (driveId, roundNumber, candidateId, segmentId) => {
    const { url } = await apiGet(`/api/v1/drives/${driveId}/rounds/${roundNumber}/candidates/${candidateId}/recording/link`, segmentId ? { segment: segmentId } : undefined)
    return resolveAssetUrl(url)
}
export const getCandidateRecordingUrl = async (driveId, roundNumber, candidateId, segmentId) => {
    const response = await client.get(`/api/v1/drives/${driveId}/rounds/${roundNumber}/candidates/${candidateId}/recording`, { responseType: 'blob', params: segmentId ? { segment: segmentId } : undefined })
    return window.URL.createObjectURL(response.data)
}
// Authenticated (HR) - a proctoring screenshot (camera or screen). The image endpoint needs the bearer token, which an <img src>
// cannot send, so it is fetched as a blob and shown through an object URL.
export const getViolationImageUrl = async (path) => {
    const response = await client.get(String(path).replace(/^https?:\/\/[^/]+/, ''), { responseType: 'blob' })
    return window.URL.createObjectURL(response.data)
}
// Authenticated (HR) - downloads the candidate's uploaded resume file. Uses
// the shared axios client (not a bare <a href>) because auth is a bearer
// token in memory, not a cookie a plain link request would carry.
export const downloadCandidateResume = async (driveId, roundNumber, candidateId, filename) => {
    const response = await client.get(`/api/v1/drives/${driveId}/rounds/${roundNumber}/candidates/${candidateId}/resume`, { responseType: "blob" })
    const url = window.URL.createObjectURL(response.data)
    const link = document.createElement("a")
    link.href = url
    link.download = filename || "resume"
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.URL.revokeObjectURL(url)
}
// Sends the invite email again to people who have not finished (a failed or lost first invite).
export const resendInvites = (driveId, roundNumber, candidateIds) =>
    apiPost(`/api/v1/drives/${driveId}/rounds/${roundNumber}/candidates/invite`, { candidateIds })
export const addRoundToInterviewDrive = (driveId, payload) => apiPost(`/api/v1/drives/${driveId}/rounds`, payload)
export const deleteInterviewDrive = (driveId) => apiDelete(`/api/v1/drives/${driveId}`)
export const restoreInterviewDrive = (driveId) => apiPost(`/api/v1/drives/${driveId}/restore`)
export const updateDriveStatus = (driveId, status) => apiPatch(`/api/v1/drives/${driveId}/status`, { status })
export const updateRoundStatus = (driveId, roundNumber, status) => apiPatch(`/api/v1/drives/${driveId}/rounds/${roundNumber}/status`, { status })
export const updateRound = (driveId, roundNumber, payload) => apiPatch(`/api/v1/drives/${driveId}/rounds/${roundNumber}`, payload)
export const updateCandidateStatus = (driveId, roundNumber, candidateId, status) =>
    apiPatch(`/api/v1/drives/${driveId}/rounds/${roundNumber}/candidates/${candidateId}/status`, { status })
export const updateCandidate = (driveId, roundNumber, candidateId, payload) =>
    apiPatch(`/api/v1/drives/${driveId}/rounds/${roundNumber}/candidates/${candidateId}`, payload)
export const removeCandidate = (driveId, roundNumber, candidateId) =>
    apiDelete(`/api/v1/drives/${driveId}/rounds/${roundNumber}/candidates/${candidateId}`)
export const communicateWithCandidates = (driveId, roundNumber, payload) =>
    apiPost(`/api/v1/drives/${driveId}/rounds/${roundNumber}/candidates/communicate`, payload)

// Downloads only the drives matching the caller's current filters - same
// filter set listInterviewDrives accepts, so the exported file always
// matches what's on screen (integration.md #16).
// One exam's results as CSV (roll number, score, pass/fail, integrity flags) - the file name comes from the server.
export const exportDriveResultsCsv = async (driveId) => {
    const res = await client.get(`/api/v1/drives/${driveId}/results/export`, { responseType: "blob" })
    const disposition = res.headers?.["content-disposition"] || ""
    const name = /filename="([^"]+)"/.exec(disposition)?.[1] || "results.csv"
    const url = URL.createObjectURL(new Blob([res.data], { type: "text/csv;charset=utf-8" }))
    const link = document.createElement("a")
    link.href = url
    link.download = name
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
}

export const exportDrivesCsv = async (params) => {
    const res = await client.get("/api/v1/drives/export", { params, responseType: "blob" })
    const blob = new Blob([res.data], { type: "text/csv;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = `drives-export-${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
}

// Candidates (aggregated across every drive/round for the organization)
export const listAllCandidates = (params) => apiGetList("/api/v1/candidates", params)

// CSV export bypasses the {success,data} envelope (it's a raw file), so it
// goes through the axios client directly rather than apiGet/apiGetList.
// Downloads only the filtered dataset the caller asked for - never the
// full unfiltered table with client-side filtering (integration.md #16).
export const exportCandidatesCsv = async (params) => {
    const res = await client.get("/api/v1/candidates/export", { params, responseType: "blob" })
    const blob = new Blob([res.data], { type: "text/csv;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = `candidates-export-${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
}

// Reports page KPI/funnel/department-breakdown widgets - same aggregate the
// per-organization dashboard uses, just consumed directly here instead of
// through useOrganizationDashboard (Reports doesn't need attention/activity).
export const getOrganizationReport = (range) => apiGet("/api/v1/organizations/me/dashboard/trends", { range })
export const getOrganizationReportSummary = () => apiGet("/api/v1/organizations/me/dashboard/summary")

// Team & Access Control APIs
export const getTeamMembers = () => apiGet("/api/v1/organization/team")
export const inviteTeamMember = (payload) => apiPost("/api/v1/organization/team/invite", payload)
export const removeTeamMember = (id) => apiDelete(`/api/v1/organization/team/${id}`)

// Question Banks APIs
export const getQuestionBanks = () => apiGet("/api/v1/question-banks")
export const createQuestionBank = (payload) => apiPost("/api/v1/question-banks", payload)
export const updateQuestionBank = (id, payload) => apiPatch(`/api/v1/question-banks/${id}`, payload)
export const deleteQuestionBank = (id) => apiDelete(`/api/v1/question-banks/${id}`)

// Notification Templates APIs
export const getNotificationTemplates = () => apiGet("/api/v1/organization/templates")
export const createNotificationTemplate = (payload) => apiPost("/api/v1/organization/templates", payload)
export const updateNotificationTemplate = (id, payload) => apiPut(`/api/v1/organization/templates/${id}`, payload)
export const deleteNotificationTemplate = (id) => apiDelete(`/api/v1/organization/templates/${id}`)
export const previewNotificationTemplate = (id, payload) => apiPost(`/api/v1/organization/templates/${id}/preview`, payload)

// SMTP Settings APIs
export const getSmtpSettings = () => apiGet("/api/v1/organization/smtp")
export const updateSmtpSettings = (payload) => apiPut("/api/v1/organization/smtp", payload)
export const testSmtpConnection = (payload) => apiPost("/api/v1/organization/smtp/test", payload)

// Recruiter: the stored AI-interview conversation for one candidate (tenant-scoped on the server).
export const getCandidateTranscript = (driveId, roundNumber, candidateId) =>
    apiGet(`/api/v1/drives/${driveId}/rounds/${roundNumber}/candidates/${candidateId}/transcript`)

// Recent happenings: candidates who finished a test or an AI interview.
export const listOrganizationNotifications = () => apiGet("/api/v1/organization/notifications")

// The AI drafts interview questions from a description; nothing is saved until the hiring team adds them.
export const generateInterviewQuestions = (body) => apiPost("/api/v1/drives/generate-questions", body, { timeout: 120000 })
