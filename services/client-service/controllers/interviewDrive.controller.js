import { getAvailableInterviewLanguages } from "../services/voiceProvider.service.js"
import * as driveService from "../services/interviewDrive.service.js"
import * as recordingService from "../services/recording.service.js"
import { ok, ApiError } from "../utils/response.js"
import { signRecordingLink, verifyRecordingLink } from "../utils/recordingLink.js"
import { candidateCompletionReceipt } from "../utils/candidateQuestions.js"

export const createDrive = async (req, res, next) => {
    try {
        const tenantId = req.user?.tenantId
        const drive = await driveService.createDrive(tenantId, req.body, { requestId: req.requestId, correlationId: req.correlationId })
        ok(res, { ...drive.toObject(), inviteSummary: drive.$locals?.inviteSummary })
    } catch (error) {
        next(error)
    }
}

export const getPublicDriveBySlug = async (req, res, next) => {
    try { ok(res, await driveService.getPublicDriveBySlug(req.params.link)) } catch (error) { next(error) }
}

export const getPublicApplicationPrefill = async (req, res, next) => {
    try {
        const token = req.query.token || req.query.prefillToken
        ok(res, await driveService.getPublicApplicationPrefill(req.params.link, req.query.email, token))
    } catch (error) {
        next(error)
    }
}

export const applyToPublicDrive = async (req, res, next) => {
    try {
        const ctx = { requestId: req.requestId, correlationId: req.correlationId }
        const result = await driveService.applyToPublicDrive(req.params.link, req.body, req.file, ctx)
        ok(res, result)
    } catch (error) {
        next(error)
    }
}

export const getMyInterviews = async (req, res, next) => {
    try {
        if (!req.user?.roles?.includes("CANDIDATE")) throw new ApiError(403, "FORBIDDEN", "This endpoint is only for candidate accounts.")
        const interviews = await driveService.getMyInterviews(req.user.tenantId, req.user.email)
        ok(res, interviews)
    } catch (error) {
        next(error)
    }
}

const requireCandidate = (req) => {
    if (!req.user?.roles?.includes("CANDIDATE")) throw new ApiError(403, "FORBIDDEN", "This endpoint is only for candidate accounts.")
}

export const createTestLabInterview = async (req, res, next) => {
    try {
        requireCandidate(req)
        ok(res, await driveService.createTestLabInterview(req.user.tenantId, req.user, req.body || {}))
    } catch (error) {
        next(error)
    }
}

export const createCollegeLabDrive = async (req, res, next) => {
    try { ok(res, await driveService.createCollegeLabDrive(req.user?.tenantId, req.body || {})) } catch (error) { next(error) }
}

export const getTestLabReport = async (req, res, next) => {
    try {
        requireCandidate(req)
        ok(res, await driveService.getTestLabReport(req.user.tenantId, req.user.email, req.params.id, req.params.roundNumber))
    } catch (error) {
        next(error)
    }
}

export const recordCandidateViolation = async (req, res, next) => {
    try {
        requireCandidate(req)
        const { id, roundNumber } = req.params
        const { reason, snapshot, screenSnapshot } = req.body
        if (!reason) throw new ApiError(400, "REASON_REQUIRED", "A violation reason is required.")
        const result = await driveService.recordCandidateViolation(req.user.tenantId, req.user.email, id, roundNumber, reason, snapshot, screenSnapshot)
        ok(res, result)
    } catch (error) {
        next(error)
    }
}

export const completeCandidateApplication = async (req, res, next) => {
    try {
        requireCandidate(req)
        const { id, roundNumber } = req.params
        const result = await driveService.completeCandidateApplication(
            req.user.tenantId,
            req.user.email,
            id,
            roundNumber,
            req.body,
            req.file,
            req.context
        )
        ok(res, result)
    } catch (error) {
        next(error)
    }
}

export const completeCandidateInterview = async (req, res, next) => {
    try {
        requireCandidate(req)
        const { id, roundNumber } = req.params
        const result = await driveService.completeCandidateInterview(req.user.tenantId, req.user.email, id, roundNumber)
        ok(res, result)
    } catch (error) {
        next(error)
    }
}

export const rescheduleCandidateSlot = async (req, res, next) => {
    try {
        requireCandidate(req)
        const { id, roundNumber } = req.params
        const result = await driveService.rescheduleCandidateSlot(req.user.tenantId, req.user.email, id, roundNumber, req.body?.newSlot)
        ok(res, result)
    } catch (error) {
        next(error)
    }
}

export const startAgentInterview = async (req, res, next) => {
    try {
        requireCandidate(req)
        const { id, roundNumber } = req.params
        const session = await driveService.startAgentInterview(req.user.tenantId, req.user.email, id, roundNumber, req.body?.language)
        ok(res, session)
    } catch (error) {
        next(error)
    }
}

export const completeAgentInterview = async (req, res, next) => {
    try {
        requireCandidate(req)
        const { id, roundNumber } = req.params
        // The full evaluation is saved on the roster entry for HR (see the service); the candidate only gets a receipt.
        await driveService.completeAgentInterview(req.user.tenantId, req.user.email, id, roundNumber)
        ok(res, candidateCompletionReceipt())
    } catch (error) {
        next(error)
    }
}

export const saveCandidateRecording = async (req, res, next) => {
    try {
        requireCandidate(req)
        const { id, roundNumber } = req.params
        const result = await driveService.saveCandidateRecording(req.user.tenantId, req.user.email, id, roundNumber, req.file)
        ok(res, result)
    } catch (error) {
        next(error)
    }
}

export const saveRecordingChunk = async (req, res, next) => {
    try {
        requireCandidate(req)
        const { id, roundNumber } = req.params
        ok(res, await recordingService.saveRecordingChunk(req.user.tenantId, req.user.email, id, roundNumber, req.body || {}, req.file))
    } catch (error) {
        next(error)
    }
}

export const finalizeRecording = async (req, res, next) => {
    try {
        requireCandidate(req)
        const { id, roundNumber } = req.params
        ok(res, await recordingService.finalizeRecording(req.user.tenantId, req.user.email, id, roundNumber, req.body || {}))
    } catch (error) {
        next(error)
    }
}

export const getRecordingManifest = async (req, res, next) => {
    try {
        const { id, roundNumber, candidateId } = req.params
        ok(res, await recordingService.recordingManifest(req.user?.tenantId, id, roundNumber, candidateId))
    } catch (error) {
        next(error)
    }
}

export const streamCandidateRecording = async (req, res, next) => {
    try {
        const tenantId = req.user?.tenantId
        const { id, roundNumber, candidateId } = req.params
        await driveService.streamCandidateRecording(tenantId, id, roundNumber, candidateId, res, req)
    } catch (error) {
        next(error)
    }
}

// HR asks for a streaming link; the link itself carries the proof (see utils/recordingLink.js) because a <video> cannot send a bearer token.
export const getRecordingLink = async (req, res, next) => {
    try {
        const tenantId = req.user?.tenantId
        const { id, roundNumber, candidateId } = req.params
        const segment = typeof req.query.segment === "string" ? req.query.segment.slice(0, 80) : ""
        await driveService.assertRecordingExists(tenantId, id, roundNumber, candidateId, segment)
        const parts = { tenantId, driveId: id, roundNumber: String(roundNumber), candidateId, segment }
        const { exp, sig } = signRecordingLink(parts)
        const query = new URLSearchParams({ t: tenantId, exp: String(exp), sig, ...(segment ? { segment } : {}) })
        ok(res, { url: `/api/v1/drives/${id}/rounds/${roundNumber}/candidates/${candidateId}/recording/view?${query}` })
    } catch (error) {
        next(error)
    }
}

export const viewRecording = async (req, res, next) => {
    try {
        const { id, roundNumber, candidateId } = req.params
        const tenantId = typeof req.query.t === "string" ? req.query.t : ""
        const segment = typeof req.query.segment === "string" ? req.query.segment.slice(0, 80) : ""
        const parts = { tenantId, driveId: id, roundNumber: String(roundNumber), candidateId, segment }
        if (!tenantId || !verifyRecordingLink(parts, req.query.exp, req.query.sig)) {
            throw new ApiError(403, "LINK_INVALID", "This recording link is invalid or has expired.")
        }
        await driveService.streamCandidateRecording(tenantId, id, roundNumber, candidateId, res, req)
    } catch (error) {
        next(error)
    }
}

export const getCandidateTranscript = async (req, res, next) => {
    try {
        const { id, roundNumber, candidateId } = req.params
        ok(res, await driveService.getCandidateTranscript(req.user?.tenantId, id, roundNumber, candidateId))
    } catch (error) {
        next(error)
    }
}

export const downloadCandidateResume = async (req, res, next) => {
    try {
        const tenantId = req.user?.tenantId
        const { id, roundNumber, candidateId } = req.params
        await driveService.streamCandidateResume(tenantId, id, roundNumber, candidateId, res)
    } catch (error) {
        next(error)
    }
}

export const listDrives = async (req, res, next) => {
    try {
        const tenantId = req.user?.tenantId
        const { items, total, page, pageSize } = await driveService.listDrives(tenantId, req.query)
        ok(res, items, { total, page, pageSize })
    } catch (error) {
        next(error)
    }
}

export const exportDrivesCsv = async (req, res, next) => {
    try {
        const tenantId = req.user?.tenantId
        const csv = await driveService.exportDrivesCsv(tenantId, req.query)
        res.setHeader("Content-Type", "text/csv; charset=utf-8")
        res.setHeader("Content-Disposition", `attachment; filename="drives-export-${new Date().toISOString().slice(0, 10)}.csv"`)
        res.send(csv)
    } catch (error) {
        next(error)
    }
}

export const getDriveById = async (req, res, next) => {
    try {
        const tenantId = req.user?.tenantId
        const drive = await driveService.getDriveById(tenantId, req.params.id)
        ok(res, drive)
    } catch (error) {
        next(error)
    }
}

export const addCandidatesToDrive = async (req, res, next) => {
    try {
        const tenantId = req.user?.tenantId
        const drive = await driveService.addCandidatesToDrive(tenantId, req.params.id, req.body.candidates, { requestId: req.requestId, correlationId: req.correlationId }, req.body.roundNumber || 1)
        ok(res, { ...drive.toObject(), inviteSummary: drive.$locals?.inviteSummary, addSummary: drive.$locals?.addSummary })
    } catch (error) {
        next(error)
    }
}

export const resendInvites = async (req, res, next) => {
    try {
        const tenantId = req.user?.tenantId
        ok(res, await driveService.resendInvites(tenantId, req.params.id, req.params.roundNumber, req.body?.candidateIds, { requestId: req.requestId, correlationId: req.correlationId }))
    } catch (error) {
        next(error)
    }
}

export const addRoundToDrive = async (req, res, next) => {
    try {
        const tenantId = req.user?.tenantId
        const drive = await driveService.addRoundToDrive(tenantId, req.params.id, req.body, { requestId: req.requestId, correlationId: req.correlationId })
        ok(res, drive)
    } catch (error) {
        next(error)
    }
}

export const updateDriveStatus = async (req, res, next) => {
    try {
        const tenantId = req.user?.tenantId
        const drive = await driveService.updateDriveStatus(tenantId, req.params.id, req.body.status)
        ok(res, drive)
    } catch (error) {
        next(error)
    }
}

export const deleteDrive = async (req, res, next) => {
    try { ok(res, await driveService.deleteDrive(req.user?.tenantId, req.params.id, req.user?.email || req.user?.sub)) } catch (error) { next(error) }
}

export const restoreDrive = async (req, res, next) => {
    try { ok(res, await driveService.restoreDrive(req.user?.tenantId, req.params.id)) } catch (error) { next(error) }
}

export const updateRoundStatus = async (req, res, next) => {
    try {
        const tenantId = req.user?.tenantId
        const drive = await driveService.updateRoundStatus(tenantId, req.params.id, req.params.roundNumber, req.body.status, { requestId: req.requestId, correlationId: req.correlationId })
        ok(res, drive)
    } catch (error) {
        next(error)
    }
}

export const updateRound = async (req, res, next) => {
    try {
        const drive = await driveService.updateRound(req.user?.tenantId, req.params.id, req.params.roundNumber, req.body)
        ok(res, drive)
    } catch (error) {
        next(error)
    }
}

export const updateCandidateStatus = async (req, res, next) => {
    try {
        const tenantId = req.user?.tenantId
        const { id: driveId, roundNumber, candidateId } = req.params
        const drive = await driveService.updateCandidateStatus(tenantId, driveId, roundNumber, candidateId, req.body.status)
        ok(res, drive)
    } catch (error) {
        next(error)
    }
}

export const updateCandidate = async (req, res, next) => {
    try {
        const drive = await driveService.updateCandidate(req.user?.tenantId, req.params.id, req.params.roundNumber, req.params.candidateId, req.body)
        ok(res, drive)
    } catch (error) {
        next(error)
    }
}

export const removeCandidate = async (req, res, next) => {
    try {
        const drive = await driveService.removeCandidate(req.user?.tenantId, req.params.id, req.params.roundNumber, req.params.candidateId)
        ok(res, drive)
    } catch (error) {
        next(error)
    }
}

export const communicateWithCandidates = async (req, res, next) => {
    try {
        const tenantId = req.user?.tenantId
        const { id: driveId, roundNumber } = req.params
        const result = await driveService.communicateWithCandidates(
            tenantId, driveId, roundNumber, { ...req.body, requestedBy: req.user?.userId || req.user?.id || req.user?.email },
            { requestId: req.requestId, correlationId: req.correlationId }
        )
        ok(res, result)
    } catch (error) {
        next(error)
    }
}

export const refreshRoundCommunications = async (req, res, next) => {
    try {
        const result = await driveService.refreshRoundCommunications(
            req.user?.tenantId, req.params.id, req.params.roundNumber,
            { requestId: req.requestId, correlationId: req.correlationId }
        )
        ok(res, result)
    } catch (error) {
        next(error)
    }
}

// Internal (service-to-service) - dashboard-service's per-organization
// dashboard and Reports page both need this same aggregate; tenantId comes
// from the query string here since there's no end-user JWT on this call.
export const getTenantReportInternal = async (req, res, next) => {
    try {
        const report = await driveService.getTenantReport(req.query.tenantId, { days: req.query.days })
        ok(res, report)
    } catch (error) {
        next(error)
    }
}

export const exportDriveResultsCsv = async (req, res, next) => {
    try {
        const { csv, title } = await driveService.exportDriveResultsCsv(req.user?.tenantId, req.params.id)
        const safe = String(title || "results").replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "results"
        res.setHeader("Content-Type", "text/csv; charset=utf-8")
        res.setHeader("Content-Disposition", `attachment; filename="${safe}-results.csv"`)
        res.send(csv)
    } catch (error) {
        next(error)
    }
}

export const exportCandidatesCsv = async (req, res, next) => {
    try {
        const tenantId = req.user?.tenantId
        const csv = await driveService.exportCandidatesCsv(tenantId, req.query)
        res.setHeader("Content-Type", "text/csv; charset=utf-8")
        res.setHeader("Content-Disposition", `attachment; filename="candidates-export-${new Date().toISOString().slice(0, 10)}.csv"`)
        res.send(csv)
    } catch (error) {
        next(error)
    }
}

export const listAllCandidates = async (req, res, next) => {
    try {
        const tenantId = req.user?.tenantId
        const result = await driveService.listAllCandidates(tenantId, req.query)
        ok(res, result.items, { total: result.total, page: result.page, pageSize: result.pageSize })
    } catch (error) {
        next(error)
    }
}

export const streamCandidateViolationSnapshot = async (req, res, next) => {
    try {
        const tenantId = req.user?.tenantId
        const { id, roundNumber, candidateId, violationIndex, type } = req.params
        await driveService.streamCandidateViolationSnapshot(tenantId, id, roundNumber, candidateId, violationIndex, type, res)
    } catch (error) {
        next(error)
    }
}

// GET /api/v1/dashboard/:metric - aggregate-only, tenant-scoped (see services/dashboard.service.js)
import * as dashboardService from "../services/dashboard.service.js"
const DASHBOARD_METRICS = { summary: "getSummary", funnel: "getFunnel", velocity: "getVelocity", "interview-intelligence": "getInterviewIntelligence", sources: "getSources", attention: "getAttention", "hiring-health": "getHiringHealth" }
export const getDashboardMetric = async (req, res, next) => {
    try {
        const fn = DASHBOARD_METRICS[req.params.metric]
        if (!fn) return next(new ApiError(404, "UNKNOWN_METRIC", "Unknown dashboard metric."))
        ok(res, await dashboardService[fn](req.user?.tenantId, req.query))
    } catch (error) {
        next(error)
    }
}

export const getInterviewLanguages = async (req, res, next) => {
    try {
        requireCandidate(req)
        ok(res, { languages: await getAvailableInterviewLanguages() })
    } catch (error) {
        next(error)
    }
}
