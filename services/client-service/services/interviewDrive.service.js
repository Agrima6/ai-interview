import { isInterviewLanguage, normalizeInterviewLanguage } from "../utils/interviewLanguages.js"
import { cleanLanguagePolicy, policyOf, startingLanguage } from "../utils/languagePolicy.js"
import { orgBrand } from "./oaBrand.service.js"
import { renderEmailHtml } from "../utils/oaEmailHtml.js"
import { isBlueCollar, blueCollarLabel } from "../utils/blueCollar.js"
import { permissionsForMode, resolveInterviewMode, normalizeInterviewMode } from "../utils/interviewMode.js"
import crypto from "crypto"
import path from "path"
import { InterviewDrive } from "../models/interviewDrive.model.js"
import { NotificationTemplate } from "../models/notificationTemplate.model.js"
import { TEMPLATE_VARIABLE_KEYS } from "../utils/defaultTemplates.js"
import { ensureDefaultTemplates } from "./notificationTemplate.service.js"
import { validatePersonName, normalizePhone } from "../utils/personInput.js"
import { closingInstant, openingInstant, parseDateOnly, todayDateOnly } from "../utils/deadline.js"
import { ApiError } from "../utils/response.js"
import mongoose from "mongoose"
import { NOT_STARTED, planMatchesHrQuestions, resolveInterviewQuestions } from "../utils/interviewQuestions.js"
import { ACTIVE_STATUSES, SKIP_MESSAGES, advanceStatus, mapServiceStatus, planDispatch } from "../utils/communicationPlan.js"
import { bookSlot, releaseSlot } from "./slotBooking.service.js"
import { resolveAvailability, publicAvailability } from "../utils/slotPolicy.js"
import { csvEscape } from "../utils/csv.js"
import { requireValidObjectId } from "../utils/validateId.js"
import { communicationServiceClient, authServiceClient } from "../config/internalClients.js"
import * as clientRepo from "../repositories/client.repository.js"
import { agentServiceClient } from "../config/agentServiceClient.js"
import { candidateSafeQuestions } from "../utils/candidateQuestions.js"
import { uploadBuffer, getObjectBuffer, getObjectStream, RESUMES_BUCKET, RECORDINGS_BUCKET, PROCTOR_BUCKET } from "../config/s3Client.js"
import { enqueueRecordingProcessing } from "../config/sqsClient.js"

const signPrefillToken = (driveId, email) => {
    const secret = process.env.ACCESS_TOKEN_SECRET
    if (!secret) throw new ApiError(500, "SERVER_MISCONFIGURED", "Link signing is not configured.")
    return crypto.createHmac("sha256", secret).update(`${driveId}:${String(email).toLowerCase().trim()}`).digest("hex")
}

// Constant-time comparison so a wrong link token can't be guessed byte by byte from response timing.
const tokensMatch = (given, expected) => {
    const a = Buffer.from(String(given || ""))
    const b = Buffer.from(String(expected || ""))
    return a.length === b.length && crypto.timingSafeEqual(a, b)
}

export const sanitizePathSegment = (str) => {
    if (!str || typeof str !== "string") return "default"
    return str
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9_-]+/g, "-")
        .replace(/^-+|-+$/g, "") || "default"
}

// Same {var}/{{var}} interpolation the frontend's renderWithSamples()
// preview uses (client/src/constants/templateVariables.js) - kept in sync
// by hand since the two run in different services/languages, but the
// substitution rule itself (single or double braces, unknown keys left
// as-is) must match or a saved template would preview differently than it
// actually sends.
const renderTemplateText = (text, values) =>
    (text || "").replace(/\{\{?\s*(\w+)\s*\}?\}/g, (match, key) => (key in values ? values[key] : match))

// Placeholders a template uses that the sender cannot fill. Sending "Hi {{candidatename}}" to a candidate is
// worse than not sending, so the request is refused up front, naming what is wrong.
export const unresolvedPlaceholders = (texts, values) => {
    const unknown = new Set()
    for (const text of texts) {
        for (const match of String(text || "").matchAll(/\{\{?\s*(\w+)\s*\}?\}/g)) if (!(match[1] in values)) unknown.add(match[1])
    }
    return [...unknown]
}

// The backend owns this, never the frontend - a client-generated
// Math.random() slug could collide, isn't guaranteed unique, and gives a
// candidate-facing URL no server-side record ever agreed to.
const generatePublicLink = () => crypto.randomBytes(6).toString("hex")

// FRONTEND_BASE_URL going missing/mistyped shouldn't produce a broken
// "undefined/apply/..." link in a candidate invite email - fall back to
// localhost (matches local dev) and always strip any trailing slash so a
// value with or without one produces the same, correctly-formed URL.
// When applications / interviews for a drive (or one of its rounds) stop, as a real instant: the END of the configured
// "apply by" calendar day in the organization's timezone. Every deadline check goes through here.
const driveTimezone = (drive) => resolveAvailability(drive).timezone
const closingOf = (drive, round) => closingInstant(round?.expiryDate || drive.expiryDate, driveTimezone(drive))
const openingOf = (drive, round) => openingInstant(round?.startDate || drive.startDate, driveTimezone(drive))

// A "YYYY-MM-DD" string becomes the date-only value (00:00 UTC); anything else (an existing Date) passes through.
const asDateOnly = (value) => (typeof value === "string" ? parseDateOnly(value.trim()) || value : value)

const buildFrontendUrl = (path) => `${(process.env.FRONTEND_BASE_URL || "http://localhost:5173").replace(/\/$/, "")}${path}`

const normalizeRoundType = (value) => {
    const normalized = String(value || "Technical").trim().toLowerCase()
    if (normalized === "hr" || normalized === "hr round") return "HR"
    if (normalized === "technical" || normalized === "technical round") return "Technical"
    if (normalized === "managerial" || normalized === "managerial round") return "Managerial Round"
    return String(value || "Technical").trim()
}

const normalizeCandidate = (candidate, index = 0) => {
    const email = String(candidate?.email || "").trim().toLowerCase()
    const exp = String(candidate?.exp || "").trim()
    const label = `Candidate ${index + 1}`
    const nameCheck = validatePersonName(candidate?.name)
    if (!nameCheck.ok) throw new ApiError(400, "INVALID_NAME", `${label}: ${nameCheck.message}`, { name: nameCheck.message })
    const name = nameCheck.value
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new ApiError(400, "INVALID_CANDIDATE", `${label} needs a valid email.`, { email: "Enter a valid email address." })
    }
    if (email.length > 254) {
        throw new ApiError(400, "INVALID_CANDIDATE", `${label} has an email that is too long.`, { email: "Email is too long." })
    }
    const phoneCheck = normalizePhone(candidate?.phone)
    if (!phoneCheck.ok) throw new ApiError(400, "INVALID_PHONE", `${label}: ${phoneCheck.message}`, { phone: phoneCheck.message })
    const phone = phoneCheck.value
    const experienceNumber = exp.match(/^\d+(?:\.\d+)?/)?.[0]
    if (exp && (!/^\d+(?:\.\d+)?(?:\s*(?:years?|yrs?))?$/.test(exp) || !experienceNumber || Number(experienceNumber) < 0 || Number(experienceNumber) > 70)) {
        throw new ApiError(400, "INVALID_EXPERIENCE", `Candidate ${index + 1} experience must be between 0 and 70 years.`)
    }
    const entry = { id: candidate.id || `candidate-${crypto.randomBytes(8).toString("hex")}`, name, email, phone, exp, status: candidate.status || "INVITED", aiScore: Number(candidate.aiScore) || 0, malpracticeFlags: Number(candidate.malpracticeFlags) || 0 }
    // Student fields (college exam drives). Trimmed and length-capped; omitted when empty so hiring rosters are unchanged.
    for (const [key, max] of [["rollNumber", 40], ["branch", 80], ["batch", 40]]) {
        const value = String(candidate?.[key] ?? "").trim().slice(0, max)
        if (value) entry[key] = value
    }
    return entry
}

// College exam drives are results-only: no shortlisting, hiring communications or next rounds. Hiring-only actions call
// this so the rule holds even if a client sends the request directly.
const assertHiringDrive = (drive, what) => {
    if (drive?.driveKind === "EXAM") {
        throw new ApiError(409, "NOT_AVAILABLE_FOR_EXAMS", `${what} is not available on an exam drive. Exam drives only record results.`)
    }
}

const normalizeCandidates = (candidates = []) => candidates.map((candidate, index) => normalizeCandidate(candidate, index))

const plainEntry = (entry) => (entry && typeof entry.toObject === "function" ? entry.toObject() : entry)

// Identity data that belongs to the person, not to one round. Advancing a
// candidate must reuse it (resume on file => slot-only flow) instead of
// asking them to start over.
const CARRY_OVER_FIELDS = ["phone", "exp", "resumeFilename", "resumeOriginalName", "preferredLanguage", "agentCandidateId"]

// Builds the roster entry for `normalized` inside `round`:
//  - already on this round's roster: keep everything the candidate/agent has
//    produced (resume, slot, language, scores, reports) - re-saving a round
//    must never wipe it. Only the recruiter-editable fields are refreshed.
//  - new to this round but present in an earlier one: identity data is carried
//    over from the most recent earlier round; round-specific state (status,
//    score, slot, attempt, agent interview/report, violations) starts clean.
//  - otherwise: a plain new entry.
export const buildRosterEntry = (normalized, round, drive) => {
    const email = normalized.email
    const existing = (round.candidates || []).find((item) => String(item.email || "").toLowerCase() === email)
    if (existing) {
        const base = plainEntry(existing)
        return { ...base, name: normalized.name, email, phone: normalized.phone || base.phone || "", exp: normalized.exp || base.exp || "" }
    }
    const earlier = (drive.rounds || [])
        .filter((item) => item.roundNumber < round.roundNumber)
        .sort((a, b) => b.roundNumber - a.roundNumber)
        .map((item) => (item.candidates || []).find((c) => String(c.email || "").toLowerCase() === email))
        .find(Boolean)
    const entry = { ...normalized, status: "INVITED", aiScore: 0, malpracticeFlags: 0 }
    if (round.roundNumber > 1 && earlier) {
        const prior = plainEntry(earlier)
        entry.id = prior.id || entry.id
        for (const field of CARRY_OVER_FIELDS) {
            if (prior[field] && !entry[field]) entry[field] = prior[field]
        }
        entry.demoAlwaysLive = Boolean(prior.demoAlwaysLive)
    } else if (round.roundNumber === 1) {
        // Round 1 keeps the previous behaviour (status/score supplied by the caller).
        return normalized
    }
    return entry
}

const repairRoundStatuses = async (drive) => {
    if (!Array.isArray(drive.rounds) || drive.rounds.length === 0) return drive
    let changed = false

    if (drive.status === "DRAFT") {
        drive.rounds.forEach((round) => {
            if (round.status !== "DRAFT") {
                round.status = "DRAFT"
                changed = true
            }
        })
        if (drive.currentRound !== 1) {
            drive.currentRound = 1
            changed = true
        }
    } else {
        const activeRounds = drive.rounds.filter((round) => round.status === "ACTIVE")
        if (activeRounds.length > 1) {
            const currentRound = drive.rounds.find((round) => round.roundNumber === drive.currentRound) || activeRounds[activeRounds.length - 1]
            drive.rounds.forEach((round) => {
                const expectedStatus = round.roundNumber === currentRound.roundNumber
                    ? "ACTIVE"
                    : round.roundNumber < currentRound.roundNumber && round.status === "ACTIVE"
                    ? resolveEndStatus("COMPLETED", [round])
                    : round.status
                if (round.status !== expectedStatus) {
                    round.status = expectedStatus
                    changed = true
                }
            })
        }
    }

    if (changed) await drive.save()
    return drive
}

// Dates in emails: "8 Nov 2026", never "11/8/2026" (which is 8 November or 11 August depending on who reads it).
const formatEmailDateTime = (value) => new Date(value).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata", timeZoneName: "short" })
const formatEmailDate = (value) => (value ? new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }) : "")

// The name an organization's emails come from: the 'From name' saved in Settings → Email when there is one, otherwise the
// organization's name.
const senderNameOf = (org) => String(org?.smtp?.fromName || org?.name || "").trim() || undefined

// A message the organization wrote (plain text, paragraphs separated by blank lines) in the designed email shell, with the
// organization's own logo and name at the top. The plain text stays as the fallback for mail apps that show only text.
const brandedTextEmail = (org, subject, text, cta) => renderEmailHtml({
    brand: orgBrand(org), heading: subject || "A message from your organizer",
    paragraphs: String(text || "").split(/\n{2,}/).map((p) => p.trim()).filter(Boolean), ...(cta ? { cta } : {}), footer: `Sent by ${org?.name || "your organizer"} through WorkmateIQ.`,
})

// The invite email is one template; these variables decide whether it talks about an interview (hiring) or an exam
// (college), so a student is never told they are a "candidate" applying for a "role".
const inviteWording = (drive) => (drive.driveKind === "EXAM"
    ? {
        invite_phrase: "the AI-powered exam", invite_noun: "exam", title_label: "Exam", org_label: "College", deadline_label: "Complete by",
        portal_label: "Student Portal", subject_action: "the exam",
        portal_help: "Sign in to your student portal to share your details, upload your resume, and choose your exam slot.",
        invite_eyebrow: "You're invited to an exam", invite_tagline: "A proctored AI exam you can take at a time that suits you.",
    }
    : {
        invite_phrase: "an AI-powered interview for", invite_noun: "interview", title_label: "Role", org_label: "Company", deadline_label: "Apply by",
        portal_label: "Candidate Portal", subject_action: "interview for",
        portal_help: "Sign in to your candidate portal to share your background details, upload your resume, and choose your interview slot.",
        invite_eyebrow: "You're invited to interview", invite_tagline: "A quick, flexible interview experience - on your schedule.",
    })

// Fires one CANDIDATE_INVITE email per candidate - best-effort (a slow/
// unavailable communication-service must never fail drive/round creation,
// the roster is already persisted regardless of whether the email goes
// out). Every candidate gets the same public apply link since the
// interview isn't tied to one candidate's identity yet (no auth/session
// exists per-candidate - see backend.md's not-yet-built Interview Service).
//
// Returns { attempted, failed: [{ email, reason }], skipped } so the caller can tell the person what happened instead
// of the failure living only in a server log. Up to INVITE_AWAIT_LIMIT candidates are awaited; a large import keeps
// sending in the background and reports { pending: true }.
const INVITE_AWAIT_LIMIT = 25

// A later round is not a fresh application: the candidate already has an account and a resume on file, so the
// message says they are moving forward and only asks them to confirm a slot, with THAT round's deadline.
export const roundWording = (drive, round) => {
    const base = inviteWording(drive)
    if (!round || Number(round.roundNumber) <= 1) return base
    const n = Number(round.roundNumber)
    return {
        ...base,
        invite_phrase: `Round ${n} of the AI-powered interview for`,
        subject_action: `Round ${n} of the interview for`,
        invite_eyebrow: "You're moving forward",
        invite_tagline: `You've been selected for Round ${n}.`,
        deadline_label: "Complete by",
        portal_help: "Sign in to your candidate portal. Your resume is already on file - you only need to confirm your interview slot.",
    }
}

// Which of the organization's own templates an invitation uses (null = fall back to the platform's built-in email):
//  - Round 2 and later: the active invitation template written for that round;
//  - Round 1: the template the recruiter chose for this drive, else the text they customised, else the
//    organization's default "Interview Invitation".
export const resolveInvitationTemplate = async (tenantId, drive, round) => {
    const roundNumber = Number(round?.roundNumber) || 1
    await ensureDefaultTemplates(tenantId)       // an organization that never opened Templates still has its defaults
    const active = { tenantId, type: "EMAIL", purpose: "INVITATION", status: { $ne: "INACTIVE" } }
    if (roundNumber > 1) {
        const template = await NotificationTemplate.findOne({ ...active, roundNumber }).lean()
        return template ? { subject: template.subject, body: template.body } : null
    }
    const settings = drive.communicationSettings || {}
    const chosenId = settings.invitationTemplateId
    if (chosenId) {
        const idClauses = [{ templateId: String(chosenId) }]
        if (/^[0-9a-fA-F]{24}$/.test(String(chosenId))) idClauses.push({ _id: chosenId })
        const chosen = await NotificationTemplate.findOne({ tenantId, type: "EMAIL", status: { $ne: "INACTIVE" }, $or: idClauses }).lean()
        if (chosen) return { subject: chosen.subject, body: settings.invitationCustom && settings.invitationText ? settings.invitationText : chosen.body }
    }
    if (settings.invitationText) return { subject: null, body: settings.invitationText }
    const fallback = await NotificationTemplate.findOne({ ...active, $or: [{ defaultKey: "EMAIL_INVITATION" }, { roundNumber: 1 }] }).sort({ createdAt: 1 }).lean()
    return fallback ? { subject: fallback.subject, body: fallback.body } : null
}

const inviteCandidates = async (tenantId, drive, candidates, ctx, round = null) => {
    if (!candidates?.length) return { attempted: 0, failed: [] }
    if (!drive.publicLink) {
        console.error(`[client-service] invites NOT sent for drive ${drive._id}: it has no public link (enablePublicLink=${drive.enablePublicLink})`)
        return { attempted: 0, failed: [], skipped: "NO_PUBLIC_LINK" }
    }
    const pending = []
    const failed = []
    const org = await clientRepo.findById(tenantId).catch(() => null)
    const laterRound = round && Number(round.roundNumber) > 1 ? round : null
    // The deadline shown is the one configured for THIS round, falling back to the drive's only when the round has none.
    const expiryDate = formatEmailDate(round?.expiryDate || drive.expiryDate)
    const loginUrl = buildFrontendUrl("/login")
    const wording = roundWording(drive, round)
    const orgTemplate = await resolveInvitationTemplate(tenantId, drive, round).catch((err) => {
        console.error("[client-service] invitation template lookup failed, using the built-in email:", err.message)
        return null
    })

    for (const candidate of candidates) {
        if (!candidate.email) continue

        // Pre-provision the candidate account in auth-service right away (plan 09 auth-first onboarding)
        let credentials = null
        try {
            credentials = await authServiceClient.createCandidateUser(
                { email: candidate.email, name: candidate.name, tenantId },
                ctx
            )
        } catch (err) {
            console.error(`[client-service] candidate account pre-provisioning failed for ${candidate.email}:`, err.message)
        }

        const isExisting = credentials?.existingAccount === true
        const tempPassword = credentials?.password || "(Use your existing WorkmateIQ password)"
        const token = signPrefillToken(String(drive._id), candidate.email)
        // The public apply link only ever opens Round 1. Later rounds are reached by signing in to the candidate room.
        const interviewLink = laterRound
            ? buildFrontendUrl("/candidate/room")
            : buildFrontendUrl(`/apply/${drive.publicLink}?email=${encodeURIComponent(candidate.email)}&token=${token}`)

        const templateVariables = {
            candidate_name: candidate.name || "there",
            drive_title: drive.title,
            company_name: org?.name || "the hiring team",
            interview_link: interviewLink,
            expiry_date: expiryDate,
            round_number: String(round?.roundNumber || 1),
            round_title: round?.title || "Round 1",
            interview_date: candidate.interviewSlot ? formatEmailDateTime(candidate.interviewSlot) : "to be scheduled",
            login_url: loginUrl,
            login_email: candidate.email,
            temp_password: tempPassword,
        }
        // An organization template is rendered here and sent as final text; the built-in email is used only when the
        // organization has none. Unknown placeholders are left out rather than shown to the candidate as raw {tags}.
        const blankUnknown = (text) => renderTemplateText(text, templateVariables).replace(/\{\{?\s*\w+\s*\}?\}/g, "")
        const emailSend = communicationServiceClient.send({
            entityType: "CLIENT", entityId: tenantId, channel: "EMAIL",
            eventType: "CANDIDATE_INVITE", recipient: candidate.email,
            ...(orgTemplate ? (() => {
                const subject = blankUnknown(orgTemplate.subject || `You're invited to interview for {drive_title} at {company_name}`)
                const body = blankUnknown(orgTemplate.body)
                // The organization's own wording, sent as a designed email with its logo and name (plain text stays as the fallback).
                return { subject, body, html: brandedTextEmail(org, subject, body, { label: "Open your interview", url: interviewLink }) }
            })() : {}),
            variables: {
                candidate_name: candidate.name || "there",
                drive_title: drive.title,
                company_name: org?.name || "the hiring team",
                // The organization's own logo, shown at the top of the email (empty when it has not uploaded one).
                company_logo_url: orgBrand(org).logoUrl,
            from_name: senderNameOf(org),
                interview_link: interviewLink,
                login_url: loginUrl,
                login_email: candidate.email,
                temp_password: tempPassword,
                existing_account: isExisting ? "true" : "false",
                ...wording,
                expiry_date: expiryDate,
                supportEmail: process.env.SUPPORT_EMAIL || "support@workmateiq.com",
            },
            metadata: { driveId: String(drive._id), candidateId: candidate.id, roundNumber: round?.roundNumber || 1 },
        }, ctx).catch((err) => {
            console.error(`[client-service] candidate-invite email failed for ${candidate.email} (${err.status || "no status"} ${err.code || ""}):`, err.message)
            failed.push({ email: candidate.email, reason: err.code || err.message })
        })
        pending.push(emailSend)

        if (drive.communicationSettings?.whatsappEnabled && candidate.phone) {
            const rawBody = drive.communicationSettings.whatsappText ||
                "Hi {{candidate_name}}! You've been invited to the AI interview for *{{drive_title}}* at {{company_name}}. Sign in with your email ({{login_email}}) at {{login_url}} to upload your resume and confirm your interview slot before {{expiry_date}}."
            const body = renderTemplateText(rawBody, {
                candidate_name: candidate.name || "there",
                drive_title: drive.title,
                company_name: org?.name || "the hiring team",
                interview_link: interviewLink,
                login_url: loginUrl,
                login_email: candidate.email,
                temp_password: tempPassword,
                expiry_date: expiryDate,
            })
            communicationServiceClient.send({
                entityType: "CLIENT", entityId: tenantId, channel: "WHATSAPP",
                eventType: "CANDIDATE_INVITE", recipient: candidate.phone,
                body,
                variables: {
                    candidate_name: candidate.name || "there",
                    drive_title: drive.title,
                    company_name: org?.name || "the hiring team",
                    interview_link: interviewLink,
                    login_url: loginUrl,
                    login_email: candidate.email,
                    temp_password: tempPassword,
                    expiry_date: expiryDate,
                },
                metadata: { driveId: String(drive._id), candidateId: candidate.id },
            }, ctx).catch((err) => console.error(`[client-service] candidate-invite whatsapp failed for ${candidate.phone}:`, err.message))
        }
    }

    const attempted = candidates.filter((c) => c.email).length
    // Remember when this went out so a re-invite can refuse a double-click.
    const invitedIds = candidates.filter((c) => c.email).map((c) => c.id)
    const roundNumber = round?.roundNumber || 1
    await InterviewDrive.updateOne(
        { _id: drive._id },
        { $set: { "rounds.$[r].candidates.$[c].lastInviteAt": new Date() } },
        { arrayFilters: [{ "r.roundNumber": roundNumber }, { "c.id": { $in: invitedIds } }] }
    ).catch((err) => console.error("[client-service] could not record invite time:", err.message))
    // Billing counts invitations: once the sends have settled, stamp the first successful one on each candidate, and clear the
    // double-click guard on the ones that failed so they can be sent again straight away.
    const recordOutcome = Promise.all(pending).then(async () => {
        const failedEmails = new Set(failed.map((f) => String(f.email).toLowerCase()))
        const sentIds = candidates.filter((c) => c.email && !failedEmails.has(String(c.email).toLowerCase())).map((c) => c.id)
        const failedIds = invitedIds.filter((id) => !sentIds.includes(id))
        if (sentIds.length) await InterviewDrive.updateOne({ _id: drive._id }, { $set: { "rounds.$[r].candidates.$[c].invitedAt": new Date() } }, { arrayFilters: [{ "r.roundNumber": roundNumber }, { "c.id": { $in: sentIds }, "c.invitedAt": null }] })
        if (failedIds.length) await InterviewDrive.updateOne({ _id: drive._id }, { $unset: { "rounds.$[r].candidates.$[c].lastInviteAt": "" } }, { arrayFilters: [{ "r.roundNumber": roundNumber }, { "c.id": { $in: failedIds }, "c.invitedAt": null }] })
    }).catch((err) => console.error("[client-service] could not record the invitation outcome:", err.message))
    if (candidates.length > INVITE_AWAIT_LIMIT) return { attempted, failed: [], pending: true }
    await recordOutcome
    return { attempted, failed }
}

export const createDrive = async (tenantId, driveData, ctx) => {
    if (!tenantId) throw new ApiError(403, "TENANT_REQUIRED", "Tenant context is missing.")
    const isDraft = driveData.status === "DRAFT"
    if (!isDraft && (!driveData.title || !driveData.roleCategory || !driveData.department || !driveData.roundType || !driveData.startDate || !driveData.expiryDate)) {
        throw new ApiError(400, "MISSING_FIELDS", "Title, role, department, interview type, start date, and expiry date are mandatory.")
    }
    // Dates are calendar days (see utils/deadline.js): parsed strictly, stored at 00:00 UTC, and "today" is the
    // organization's own calendar day - never the server's or UTC's.
    const today = todayDateOnly(resolveAvailability(driveData).timezone)
    const parsedStart = driveData.startDate ? parseDateOnly(driveData.startDate) : today
    const parsedExpiry = driveData.expiryDate ? parseDateOnly(driveData.expiryDate) : new Date(today.getTime() + 14 * 86400000)
    const startDate = parsedStart || today
    const expiryDate = parsedExpiry || new Date(today.getTime() + 14 * 86400000)
    if (!isDraft && !parsedStart) throw new ApiError(400, "INVALID_START_DATE", "Start date must be a valid date (YYYY-MM-DD).")
    if (!isDraft && !parsedExpiry) throw new ApiError(400, "INVALID_EXPIRY_DATE", "Expiry date must be a valid date (YYYY-MM-DD).")
    const windowDays = (expiryDate - startDate) / 86400000
    if (!isDraft && startDate < today) throw new ApiError(400, "INVALID_START_DATE", "Start date cannot be earlier than today.")
    if (!isDraft && (expiryDate < startDate || windowDays > 50)) throw new ApiError(400, "INVALID_EXPIRY_DATE", "Expiry date must be within 50 days of the start date.")

    const initialCandidates = normalizeCandidates(driveData.importedCandidateList || [])
    // The kind comes from who is creating the drive (a college is always exam-only), never from the request body.
    const tenant = await clientRepo.findById(tenantId).catch(() => null)
    const driveKind = tenant?.type === "COLLEGE" ? "EXAM" : "HIRING"
    const totalRounds = driveKind === "EXAM" ? 1 : Math.min(Math.max(Number(driveData.totalRounds) || 1, 1), 4)
    const status = isDraft ? "DRAFT" : "ACTIVE"
    const rounds = Array.from({ length: isDraft ? 1 : totalRounds }, (_, index) => ({
        roundNumber: index + 1,
        title: `Round ${index + 1}: ${driveData.roundType || "Technical Assessment"}`,
        type: normalizeRoundType(driveData.roundType),
        status: isDraft ? "DRAFT" : index === 0 ? "ACTIVE" : "PENDING",
        startDate,
        expiryDate,
        passingThreshold: driveData.passingThreshold || 70,
        interviewMode: normalizeInterviewMode(driveData.interviewMode),
        skillRubrics: driveData.skillRubrics || [],
        questionMode: driveData.questionMode || "PREBUILT",
        questionBankTitle: driveData.questionBankTitle,
        questionBankId: driveData.questionBankId || null,
        questions: driveData.questions || driveData.customQuestionsList || [],
        customQuestions: driveData.customQuestionsList || driveData.questions || [],
        candidates: index === 0 ? initialCandidates : [],
    }))
    const newDrive = new InterviewDrive({
        ...driveData,
        tenantId,
        driveKind,
        title: driveData.title || "Untitled Interview Drive",
        roleCategory: driveData.roleCategory || "UNSPECIFIED",
        department: driveData.department || "UNSPECIFIED",
        experienceLevel: driveData.experienceLevel || "Not specified",
        roundType: driveData.roundType || "Technical Round",
        totalRounds,
        startDate,
        expiryDate,
        status,
        interviewMode: normalizeInterviewMode(driveData.interviewMode) || undefined,   // undefined -> schema default
        languagePolicy: cleanLanguagePolicy(driveData.languagePolicy),
        currentRound: 1,
        questionBankId: driveData.questionBankId || null,
        questions: driveData.questions || driveData.customQuestionsList || [],
        customQuestionsList: driveData.customQuestionsList || driveData.questions || [],
        rounds,
        publicLink: status === "ACTIVE" && driveData.enablePublicLink !== false ? generatePublicLink() : null,
    })

    const saved = await newDrive.save()
    if (status === "ACTIVE") saved.$locals.inviteSummary = await inviteCandidates(tenantId, saved, initialCandidates, ctx)
    return saved
}

const REINVITE_COOLDOWN_MS = 60 * 1000
const REINVITE_MAX = 200

// Sends the invite email again to chosen students/candidates who have not finished: for an invite that failed or was
// lost. Completed attempts are never re-invited, and one that went out less than a minute ago is skipped, so a
// double-click cannot mail someone twice.
export const resendInvites = async (tenantId, driveId, roundNumber, candidateIds, ctx) => {
    if (!tenantId) throw new ApiError(403, "TENANT_REQUIRED", "Tenant context is missing.")
    requireValidObjectId(driveId, "DRIVE_NOT_FOUND", "Interview drive not found.")
    if (!Array.isArray(candidateIds) || candidateIds.length === 0) throw new ApiError(400, "CANDIDATES_REQUIRED", "Choose at least one person to invite again.")
    if (candidateIds.length > REINVITE_MAX) throw new ApiError(400, "CANDIDATE_LIMIT", `You can send at most ${REINVITE_MAX} invites at a time.`)

    const drive = await InterviewDrive.findOne({ _id: driveId, tenantId })
    if (!drive) throw new ApiError(404, "DRIVE_NOT_FOUND", "Interview drive not found.")
    if (drive.status !== "ACTIVE") throw new ApiError(409, "DRIVE_NOT_ACTIVE", "Invites can only be sent while the drive is open.")
    const round = drive.rounds?.find((item) => item.roundNumber === Number(roundNumber))
    if (!round) throw new ApiError(404, "ROUND_NOT_FOUND", "Round not found on this drive.")
    if (round.status !== "ACTIVE") throw new ApiError(409, "ROUND_NOT_ACTIVE", "Invites can only be sent while the round is open.")

    const wanted = new Set(candidateIds.map(String))
    const skipped = []
    const toInvite = []
    for (const c of round.candidates.filter((x) => wanted.has(x.id))) {
        if (c.status === "COMPLETED") skipped.push({ email: c.email, reason: "already completed" })
        else if (c.lastInviteAt && Date.now() - new Date(c.lastInviteAt).getTime() < REINVITE_COOLDOWN_MS) skipped.push({ email: c.email, reason: "an invite was sent a moment ago" })
        else toInvite.push(c)
    }
    if (toInvite.length === 0) {
        throw new ApiError(409, "NOTHING_TO_SEND", skipped.length ? `Nobody was invited: ${skipped[0].reason}.` : "None of the chosen people were found on this drive.")
    }
    const inviteSummary = await inviteCandidates(tenantId, drive, toInvite.map(plainEntry), ctx, round)
    return { inviteSummary, sent: toInvite.length, skipped }
}

export const addCandidatesToDrive = async (tenantId, driveId, candidates, ctx, roundNumber = 1, { invite = true } = {}) => {
    if (!tenantId) throw new ApiError(403, "TENANT_REQUIRED", "Tenant context is missing.")
    requireValidObjectId(driveId, "DRIVE_NOT_FOUND", "Interview drive not found.")
    if (!Array.isArray(candidates) || candidates.length === 0) throw new ApiError(400, "CANDIDATES_REQUIRED", "At least one candidate is required.")
    if (candidates.length > 500) throw new ApiError(400, "CANDIDATE_LIMIT", "Maximum 500 candidates can be imported at once.")

    const drive = await InterviewDrive.findOne({ _id: driveId, tenantId })
    if (!drive) throw new ApiError(404, "DRIVE_NOT_FOUND", "Interview drive not found.")
    if (drive.status === "ARCHIVED") throw new ApiError(409, "ARCHIVED_DRIVE", "Archived drives cannot accept candidate uploads.")
    const round = drive.rounds?.find((item) => item.roundNumber === Number(roundNumber))
    if (!round) throw new ApiError(409, "ROUND_NOT_FOUND", "This drive has no active round.")
    if (round.status !== "ACTIVE") throw new ApiError(409, "ROUND_NOT_ACTIVE", "Activate this round before adding candidates.")

    const existingDriveCandidates = drive.rounds.flatMap((item) => item.candidates || [])
    const existingEmails = new Set(existingDriveCandidates.map((candidate) => candidate.email.toLowerCase()))
    const existingPhones = new Set(existingDriveCandidates.map((candidate) => candidate.phone).filter(Boolean))
    const existingRolls = new Set(existingDriveCandidates.map((candidate) => candidate.rollNumber?.toLowerCase()).filter(Boolean))
    const additions = []
    const skipped = []   // { email, reason } - shown to the person instead of vanishing
    for (const [index, candidate] of candidates.entries()) {
        const normalized = normalizeCandidate(candidate, index)   // the row's own position, so an error names the right row
        const { email } = normalized
        const roll = normalized.rollNumber?.toLowerCase()
        const reason = existingEmails.has(email) ? "email already on this drive"
            : normalized.phone && existingPhones.has(normalized.phone) ? "phone number already on this drive"
                : roll && existingRolls.has(roll) ? "roll number already on this drive" : null
        if (reason) { skipped.push({ email, reason }); continue }
        existingEmails.add(email)
        if (normalized.phone) existingPhones.add(normalized.phone)
        if (roll) existingRolls.add(roll)
        additions.push(normalized)
    }
    if (additions.length === 0) throw new ApiError(400, "NO_NEW_CANDIDATES", "Everyone in this list is already on the drive (same email, phone number or roll number), so nobody was added.")

    round.candidates.push(...additions)
    drive.candidatesCount = drive.rounds.reduce((total, item) => total + item.candidates.length, 0)
    await drive.save()
    drive.$locals.addSummary = { added: additions.length, skipped }
    // invite: false adds people to the roster without emailing them (they are being taken straight into the interview).
    drive.$locals.inviteSummary = invite ? await inviteCandidates(tenantId, drive, additions, ctx, round) : { attempted: 0, failed: [], skipped: "NOT_REQUESTED" }
    return drive
}

// Public (unauthenticated) - a candidate clicking their invite link isn't
// signed in, so this can never expose anything beyond what a candidate
// landing page needs: no candidate roster, no other rounds' data, no
// tenantId. Looked up by the random publicLink slug, never by _id.
export const getPublicDriveBySlug = async (link) => {
    const drive = await InterviewDrive.findOne({ publicLink: link, status: "ACTIVE" })
    if (!drive) throw new ApiError(404, "DRIVE_NOT_FOUND", "This interview link is invalid or no longer active.")

    const org = await clientRepo.findById(drive.tenantId).catch(() => null)
    const round1 = drive.rounds?.find((r) => r.roundNumber === 1)
    return {
        title: drive.title,
        roleCategory: drive.roleCategory,
        department: drive.department,
        experienceLevel: drive.experienceLevel,
        // Candidate-facing dates are real instants: the window opens at the start of the first day and closes at the
        // END of the "apply by" day in the organization's timezone.
        startDate: openingOf(drive, round1)?.toISOString() || null,
        expiryDate: closingOf(drive, round1)?.toISOString() || null,
        timezone: driveTimezone(drive),
        companyName: org?.name || null,
        expired: closingOf(drive, round1) < new Date(),
        // A candidate who already applied (found by re-visiting the same
        // link, e.g. from the confirmation email) sees a "you're in" state
        // instead of the form again - matched by email would need the
        // candidate to identify themselves first, so this is intentionally
        // left to the frontend's own localStorage-based "already applied"
        // flag rather than a server-side lookup with no candidate identity yet.
        roundOpen: round1?.status === "ACTIVE",
        // Blue-collar candidates frequently don't have a resume at all -
        // the frontend uses this to stop requiring one.
        resumeOptional: isBlueCollar(drive.roleCategory),
        // Lets the slot picker offer only times the server will accept (the server re-checks on booking).
        availability: publicAvailability(resolveAvailability(drive)),
    }
}

// Public (unauthenticated) - looks up whatever HR already entered for this
// candidate (bulk import, or added while creating the drive) so the apply
// form can pre-fill and lock those fields instead of asking the candidate
// to retype (and possibly contradict) data HR already has on file. Only
// ever matched by email, and only returns name/phone/exp - never anything
// else on the roster (score, status, other candidates).
export const getPublicApplicationPrefill = async (link, email, token) => {
    if (!email || !token) return { prefilled: false }
    const drive = await InterviewDrive.findOne({ publicLink: link, status: "ACTIVE" })
    if (!drive) throw new ApiError(404, "DRIVE_NOT_FOUND", "This interview link is invalid or no longer active.")
    const expectedToken = signPrefillToken(String(drive._id), email)
    if (!tokensMatch(token, expectedToken)) return { prefilled: false }

    const round = drive.rounds?.find((r) => r.roundNumber === 1)
    const candidate = round?.candidates.find((c) => c.email.toLowerCase() === email.toLowerCase())
    if (!candidate) return { prefilled: false }
    // Only lock fields for a bare invite - if they already fully applied,
    // there's nothing left to pre-fill (the form won't even be shown).
    if (candidate.resumeFilename || candidate.interviewSlot) return { prefilled: false }
    return { prefilled: true, name: candidate.name, phone: candidate.phone || "", exp: candidate.exp || "" }
}

// Public (unauthenticated) self-service application - a candidate filling
// out the apply page submits their own info/resume/slot directly, unlike
// addCandidatesToDrive (recruiter-driven CSV import). Reuses the same
// normalizeCandidate validation and duplicate-email guard so a candidate
// can't end up with two roster entries by re-submitting.
export const applyToPublicDrive = async (link, applicationData, resumeFile, ctx) => {
    const drive = await InterviewDrive.findOne({ publicLink: link, status: "ACTIVE" })
    if (!drive) throw new ApiError(404, "DRIVE_NOT_FOUND", "This interview link is invalid or no longer active.")
    const round = drive.rounds?.find((r) => r.roundNumber === 1)
    if (closingOf(drive, round) < new Date()) throw new ApiError(410, "DRIVE_EXPIRED", "The application deadline for this interview has passed.")
    if (!round || round.status !== "ACTIVE") throw new ApiError(409, "ROUND_NOT_OPEN", "This drive isn't accepting applications right now.")

    if (!applicationData.interviewSlot) throw new ApiError(400, "SLOT_REQUIRED", "Please choose an interview slot.")
    const slot = new Date(applicationData.interviewSlot)
    if (Number.isNaN(slot.getTime()) || slot < new Date() || slot > closingOf(drive, round)) {
        throw new ApiError(400, "INVALID_SLOT", "Please choose a valid upcoming slot before the application deadline.")
    }

    const normalized = normalizeCandidate(applicationData, 0)
    const existing = round.candidates.find((c) => c.email.toLowerCase() === normalized.email)
    // A recruiter-added roster entry (bulk import, or the invite step of
    // creating a drive) has no resume/slot yet - it's a placeholder waiting
    // for the candidate, not a completed application. Only a candidate who
    // has ALREADY filled this in for real should be blocked from doing it
    // again; a bare invite should be completed in place by their self-apply,
    // not treated as a conflict.
    if (existing && (existing.resumeFilename || existing.interviewSlot)) {
        throw new ApiError(409, "ALREADY_APPLIED", "An application with this email already exists for this drive.")
    }

    const preferredLanguage = normalizeInterviewLanguage(applicationData.preferredLanguage)

    const candidate = existing || { id: `candidate-${crypto.randomBytes(8).toString("hex")}` }

    // Resume is buffered in memory by multer (middlewares/resumeUpload.js)
    // and goes straight to S3/MinIO - resumeFilename stores the S3 object
    // key, not a local path (plan.md #11: object storage, not local disk).
    let resumeKey = existing?.resumeFilename || null
    if (resumeFile) {
        const rawExt = path.extname(resumeFile.originalname || "").toLowerCase()
        const safeExt = /^\.[a-z0-9]{1,8}$/.test(rawExt) ? rawExt : ".pdf"
        const uniqueKey = crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(8).toString("hex")
        const companyFolder = sanitizePathSegment(drive.tenantId)
        const roleFolder = sanitizePathSegment(drive.title || drive.roleCategory || "role")
        const interviewFolder = sanitizePathSegment(candidate.id)
        resumeKey = `${companyFolder}/${roleFolder}/${interviewFolder}/resume/${Date.now()}-${uniqueKey}${safeExt}`
        await uploadBuffer(RESUMES_BUCKET, resumeKey, resumeFile.buffer, resumeFile.mimetype)
    }

    // Policy + capacity + no double booking for this candidate. Throws with a specific code (SLOT_FULL, ...).
    const booking = await bookSlot({ drive, round, email: normalized.email, requested: slot })

    Object.assign(candidate, normalized, {
        id: candidate.id, // preserve the roster entry's original id when completing an existing invite
        interviewSlot: booking.slot,
        resumeFilename: resumeKey,
        resumeOriginalName: resumeFile?.originalname || existing?.resumeOriginalName || null,
        preferredLanguage,
    })
    recordSlotEvent(candidate, "BOOKED", { slot: booking.slot })
    if (!existing) round.candidates.push(candidate)
    drive.candidatesCount = drive.rounds.reduce((total, r) => total + r.candidates.length, 0)
    try {
        await drive.save()
    } catch (err) {
        await booking.release()          // never leave a place reserved for a booking that was not saved
        throw err
    }

    const org = await clientRepo.findById(drive.tenantId).catch(() => null)

    // Best-effort: issue the candidate a login so they can come back to
    // their "room" and take the interview later - failure here must never
    // block the application itself (the roster entry above already saved).
    let credentials = null
    try {
        credentials = await authServiceClient.createCandidateUser(
            { email: candidate.email, name: candidate.name, tenantId: drive.tenantId },
            ctx
        )
    } catch (err) {
        console.error(`[client-service] candidate account creation failed for ${candidate.email}:`, err.message)
    }

    communicationServiceClient.send({
        entityType: "CLIENT", entityId: drive.tenantId, channel: "EMAIL",
        eventType: "CANDIDATE_APPLICATION_CONFIRMED", recipient: candidate.email,
        variables: {
            company_logo_url: orgBrand(org).logoUrl,
            from_name: senderNameOf(org),
            candidate_name: candidate.name || "there",
            drive_title: drive.title,
            company_name: org?.name || "the hiring team",
            interview_slot: slot.toLocaleString(),
            login_email: credentials?.email || candidate.email,
            temp_password: credentials?.password || "(check your existing WorkmateIQ password)",
            login_url: buildFrontendUrl("/login"),
            supportEmail: process.env.SUPPORT_EMAIL || "support@workmateiq.com",
        },
    }, ctx).catch((err) => console.error(`[client-service] application-confirmation email failed for ${candidate.email}:`, err.message))

    return { title: drive.title, slot, candidateName: candidate.name }
}

// Candidate-scoped (authenticated CANDIDATE role) - completes their application
// (upload resume, select slot, language preference) directly from the Candidate Portal.
// e.g. "22 Sep 2026, 3:35 pm (Asia/Kolkata)" - never the server's own locale, so every reader sees the same moment.
const formatSlotForEmail = (slot, timeZone) =>
    `${new Date(slot).toLocaleString("en-IN", { timeZone, day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true })} (${timeZone})`

export const completeCandidateApplication = async (tenantId, email, driveId, roundNumber, applicationData, resumeFile, ctx) => {
    const { drive, round, candidate } = await findOwnRosterEntry(tenantId, email, driveId, roundNumber)

    assertInterviewOpen(round, candidate)
    if (closingOf(drive, round) < new Date()) {
        throw new ApiError(410, "DRIVE_EXPIRED", "The deadline for this interview has passed.")
    }
    if (round.status !== "ACTIVE" && drive.status !== "ACTIVE") {
        throw new ApiError(409, "ROUND_NOT_OPEN", "This drive is not currently accepting applications.")
    }

    if (!applicationData.interviewSlot) {
        throw new ApiError(400, "SLOT_REQUIRED", "Please choose an interview slot.")
    }
    const slot = new Date(applicationData.interviewSlot)
    if (Number.isNaN(slot.getTime()) || slot < new Date() || slot > closingOf(drive, round)) {
        throw new ApiError(400, "INVALID_SLOT", "Please choose a valid upcoming slot before the application deadline.")
    }

    let resumeKey = candidate.resumeFilename || null
    if (resumeFile) {
        const rawExt = path.extname(resumeFile.originalname || "").toLowerCase()
        const safeExt = /^\.[a-z0-9]{1,8}$/.test(rawExt) ? rawExt : ".pdf"
        const uniqueKey = crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(8).toString("hex")
        const companyFolder = sanitizePathSegment(drive.tenantId)
        const roleFolder = sanitizePathSegment(drive.title || drive.roleCategory || "role")
        const interviewFolder = sanitizePathSegment(candidate.id)
        resumeKey = `${companyFolder}/${roleFolder}/${interviewFolder}/resume/${Date.now()}-${uniqueKey}${safeExt}`
        await uploadBuffer(RESUMES_BUCKET, resumeKey, resumeFile.buffer, resumeFile.mimetype)
    } else if (!candidate.resumeFilename && !isBlueCollar(drive.roleCategory)) {
        throw new ApiError(400, "RESUME_REQUIRED", "Please upload your resume to complete your application.")
    }

    if (applicationData.phone) candidate.phone = String(applicationData.phone).trim()
    if (applicationData.exp) candidate.exp = String(applicationData.exp).trim()
    if (applicationData.preferredLanguage) {
        candidate.preferredLanguage = normalizeInterviewLanguage(applicationData.preferredLanguage)
    }

    // Re-submitting the same slot is a no-op; a different one frees the old place (previousSlot).
    const booking = await bookSlot({ drive, round, email, requested: slot, previousSlot: candidate.interviewSlot })
    recordSlotEvent(candidate, candidate.interviewSlot ? "RESCHEDULED" : "BOOKED", { slot: booking.slot, previousSlot: candidate.interviewSlot || undefined })
    candidate.interviewSlot = booking.slot
    if (resumeKey) {
        candidate.resumeFilename = resumeKey
        candidate.resumeOriginalName = resumeFile?.originalname || candidate.resumeOriginalName || "resume.pdf"
    }
    if (candidate.status === "INVITED") {
        candidate.status = "SCHEDULED"
    }
    try {
        await drive.save()
    } catch (err) {
        await booking.release()          // never leave a place reserved for a booking that was not saved
        throw err
    }

    const org = await clientRepo.findById(drive.tenantId).catch(() => null)

    // Dispatch Email 2 (CANDIDATE_APPLICATION_CONFIRMED) confirming the slot and room link
    // Awaited so the response can say what really happened; a failure never fails the booking itself.
    let confirmation = { status: "FAILED" }
    try {
        const sent = await communicationServiceClient.send({
        entityType: "CLIENT", entityId: drive.tenantId, channel: "EMAIL",
        eventType: "CANDIDATE_APPLICATION_CONFIRMED", recipient: candidate.email,
        variables: {
            company_logo_url: orgBrand(org).logoUrl,
            from_name: senderNameOf(org),
            candidate_name: candidate.name || "there",
            drive_title: drive.title,
            company_name: org?.name || "the hiring team",
            interview_slot: formatSlotForEmail(candidate.interviewSlot, resolveAvailability(drive).timezone),
            login_email: candidate.email,
            temp_password: "(Use your existing WorkmateIQ password)",
            login_url: buildFrontendUrl("/login"),
            supportEmail: process.env.SUPPORT_EMAIL || "support@workmateiq.com",
        },
        metadata: { driveId: String(drive._id), candidateId: candidate.id },
    }, ctx)
        confirmation = { status: mapServiceStatus(sent?.status), communicationId: sent?.id }
    } catch (err) {
        console.error(`[client-service] confirmation email failed for ${candidate.email}:`, err.message)
    }

    return {
        message: "Application completed successfully!",
        driveId: drive._id,
        roundNumber: round.roundNumber,
        candidateStatus: candidate.status,
        interviewSlot: candidate.interviewSlot,
        confirmation,          // QUEUED = accepted for delivery; FAILED = tell the candidate to check My Interviews
        resumeFilename: candidate.resumeFilename,
        resumeOriginalName: candidate.resumeOriginalName,
    }
}

// Candidate-scoped (authenticated CANDIDATE role) - "my interviews" for the
// candidate's own room, enriched with complete drive details and pending status.
export const getMyInterviews = async (tenantId, email) => {
    if (!tenantId || !email) return []
    const normalizedEmail = email.toLowerCase().trim()
    const org = await clientRepo.findById(tenantId).catch(() => null)
    const drives = await InterviewDrive.find({
        tenantId,
        deletedAt: null,
        status: { $ne: "ARCHIVED" },
        "rounds.candidates.email": normalizedEmail,
    })
    const results = []
    for (const drive of drives) {
        for (const round of drive.rounds || []) {
            const candidate = round.candidates?.find((c) => c.email?.toLowerCase() === normalizedEmail)
            if (!candidate) continue

            const blueCollarDrive = isBlueCollar(drive.roleCategory)
            const testLab = Boolean(org?.isTestLab)
            const hasResume = Boolean(candidate.resumeFilename) || testLab
            const hasSlot = Boolean(candidate.interviewSlot) || testLab
            const isPendingApplication = !hasSlot || (!hasResume && !blueCollarDrive)

            results.push({
                driveId: drive._id,
                driveTitle: drive.title,
                roleCategory: drive.roleCategory,
                department: drive.department,
                experienceLevel: drive.experienceLevel,
                totalRounds: drive.totalRounds || drive.rounds.length,
                roundNumber: round.roundNumber,
                roundTitle: round.title,
                roundType: round.type,
                roundStatus: round.status,
                startDate: openingOf(drive, round)?.toISOString() || null,
                expiryDate: closingOf(drive, round)?.toISOString() || null,
                interviewSlot: candidate.interviewSlot,
                candidateStatus: candidate.status,
                attemptedDate: candidate.attemptedDate,
                demoAlwaysLive: candidate.demoAlwaysLive || testLab,
                companyName: org?.name || null,
                brand: org ? orgBrand(org) : null,
                aiScore: candidate.aiScore,
                resumeFilename: candidate.resumeFilename,
                resumeOriginalName: candidate.resumeOriginalName,
                candidateName: candidate.name,
                candidatePhone: candidate.phone,
                candidateExp: candidate.exp,
                passingThreshold: round.passingThreshold || drive.passingThreshold || 70,
                interviewMode: resolveInterviewMode(round, drive),
                requiredPermissions: permissionsForMode(resolveInterviewMode(round, drive)),
                isPendingApplication,
                resumeOptional: blueCollarDrive,
                preferredLanguage: candidate.preferredLanguage || "en",
                languagePolicy: policyOf(drive),
                availability: publicAvailability(resolveAvailability(drive)),
            })
        }
    }
    // The standing demo interview (demoAlwaysLive) is pinned first; everything else by slot time.
    return results.sort((a, b) => (Number(Boolean(b.demoAlwaysLive)) - Number(Boolean(a.demoAlwaysLive))) || (new Date(a.interviewSlot || 0) - new Date(b.interviewSlot || 0)))
}

// Shared by the candidate-scoped violation/complete endpoints below - a
// candidate can only ever act on their OWN roster entry, matched by the
// email on their access token (never a client-supplied candidateId), on a
// drive that belongs to their own token's tenant.
/**
 * Internal test lab: a teammate who finished a test interview (a demoAlwaysLive candidate) can read the same evaluation HR would
 * see. Real candidates never get this - it throws for anyone who is not a test-lab candidate.
 */
export const getTestLabReport = async (tenantId, email, driveId, roundNumber) => {
    const { drive, round, candidate } = await findOwnRosterEntry(tenantId, email, driveId, roundNumber)
    if (!candidate.demoAlwaysLive) throw new ApiError(403, "FORBIDDEN", "Reports are only available for internal test interviews.")
    if (!candidate.agentReport) await refreshPendingReports(tenantId, drive, 1)
    return {
        id: candidate.id, name: candidate.name, email: candidate.email, phone: candidate.phone, exp: candidate.exp,
        driveId: String(drive._id), driveTitle: drive.title, roundNumber: round.roundNumber, status: candidate.status,
        aiScore: candidate.aiScore || 0, malpracticeFlags: candidate.malpracticeFlags || 0, attemptedDate: candidate.attemptedDate,
        interviewSlot: candidate.interviewSlot,
        violations: (candidate.violations || []).map((v) => ({ reason: v.reason, occurredAt: v.occurredAt })),
        agentReport: candidate.agentReport || null,
    }
}

/** Test lab only: a teammate creates a ready test interview for themselves from the candidate screen. */
export const createTestLabInterview = async (tenantId, user, { title, roleCategory, language } = {}) => {
    const org = await clientRepo.findById(tenantId).catch(() => null)
    if (!org?.isTestLab) throw new ApiError(403, "FORBIDDEN", "Test interviews can only be created in the test lab.")
    const email = String(user?.email || "").toLowerCase()
    if (!email) throw new ApiError(403, "FORBIDDEN", "Candidate context is missing.")
    const cleanTitle = String(title || "").trim().slice(0, 80) || `Test interview ${new Date().toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`
    const role = /^[A-Z_]{3,40}$/.test(String(roleCategory || "")) ? roleCategory : "SOFTWARE_ENGINEERING"
    const lang = ["en", "hi", "hinglish"].includes(language) ? language : "en"
    const period = { startDate: new Date(Date.now() - 86400000), expiryDate: new Date("2099-12-31T23:59:59.000Z") }
    const candidate = {
        id: `test-${crypto.randomBytes(6).toString("hex")}`, name: user.name || email.split("@")[0], email, status: "SCHEDULED", interviewSlot: new Date(Date.now() + 5 * 60 * 1000),
        aiScore: 0, malpracticeFlags: 0, violations: [], preferredLanguage: lang, demoAlwaysLive: true,
    }
    const drive = await InterviewDrive.create({
        tenantId, title: cleanTitle, roleCategory: role, department: "Engineering", experienceLevel: "1-3 yrs (Junior)", roundType: "Technical",
        status: "ACTIVE", ...period,
        rounds: [{ roundNumber: 1, title: "Round 1: Test", type: "Technical", status: "ACTIVE", ...period, candidates: [candidate] }],
    })
    return { driveId: String(drive._id), title: cleanTitle }
}

/** College lab only: a company-style campus drive (questions chosen in the UI) with the chosen student emails already on its roster. */
export const createCollegeLabDrive = async (tenantId, input = {}) => {
    const org = await clientRepo.findById(tenantId).catch(() => null)
    if (!org?.isTestLab || org.type !== "COLLEGE") throw new ApiError(403, "FORBIDDEN", "Company drives can only be created in the College Lab.")
    const text = (v, max) => String(v || "").trim().slice(0, max)
    const company = text(input.company, 60), role = text(input.role, 80)
    if (!company || !role) throw new ApiError(400, "VALIDATION_ERROR", "Choose a company and a role.")
    const questions = (Array.isArray(input.questions) ? input.questions : []).slice(0, 20)
        .map((q) => ({ id: crypto.randomBytes(4).toString("hex"), text: text(q?.text, 600), topic: text(q?.topic, 60) || "General", timeLimit: Math.min(Math.max(Number(q?.timeLimit) || 120, 30), 600), followUps: Math.min(Math.max(Math.round(Number(q?.followUps ?? 1)), 0), 3) }))
        .filter((q) => q.text)
    if (!questions.length) throw new ApiError(400, "VALIDATION_ERROR", "Add at least one question.")
    const emails = [...new Set((Array.isArray(input.emails) ? input.emails : []).map((e) => text(e, 120).toLowerCase()).filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)))].slice(0, 50)
    if (!emails.length) throw new ApiError(400, "VALIDATION_ERROR", "Choose at least one student email.")
    const year = text(input.year, 30) || "Final year", semester = text(input.semester, 10), branch = text(input.branch, 80) || "Computer Science & Engineering"
    const lang = ["en", "hi", "hinglish"].includes(input.language) ? input.language : "en"
    const period = { startDate: new Date(Date.now() - 86400000), expiryDate: new Date("2099-12-31T23:59:59.000Z") }
    const batch = [year, semester && `Sem ${semester}`].filter(Boolean).join(" · ")
    const candidates = emails.map((email) => ({
        id: `cl-${crypto.randomBytes(6).toString("hex")}`, name: email.split("@")[0].replace(/[._-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()), email,
        status: "SCHEDULED", interviewSlot: new Date(Date.now() + 5 * 60 * 1000), aiScore: 0, malpracticeFlags: 0, violations: [], preferredLanguage: lang, demoAlwaysLive: true, branch, batch,
    }))
    const title = `${role} (${company} campus drive)`.slice(0, 120)
    const drive = await InterviewDrive.create({
        tenantId, title, roleCategory: "CAMPUS_PLACEMENT", department: branch, experienceLevel: batch || year, roundType: "Technical", driveKind: "EXAM",
        status: "ACTIVE", ...period, totalRounds: 1, currentRound: 1, questions, customQuestionsList: questions, passingThreshold: Math.min(Math.max(Number(input.passingScore) || 60, 1), 100),
        rounds: [{ roundNumber: 1, title: `Round 1: ${company} mock interview`, type: "Technical", status: "ACTIVE", ...period, questionMode: "CUSTOM", questions, customQuestions: questions, passingThreshold: Math.min(Math.max(Number(input.passingScore) || 60, 1), 100), candidates }],
    })
    return { driveId: String(drive._id), title, students: emails.length }
}

export const findOwnRosterEntry = async (tenantId, email, driveId, roundNumber) => {
    if (!tenantId || !email) throw new ApiError(403, "FORBIDDEN", "Candidate context is missing.")
    requireValidObjectId(driveId, "DRIVE_NOT_FOUND", "Interview drive not found.")
    const drive = await InterviewDrive.findOne({ _id: driveId, tenantId })
    if (!drive) throw new ApiError(404, "DRIVE_NOT_FOUND", "Interview drive not found.")
    const round = drive.rounds?.find((r) => r.roundNumber === Number(roundNumber))
    if (!round) throw new ApiError(404, "ROUND_NOT_FOUND", "Round not found.")
    const candidate = round.candidates?.find((c) => c.email?.toLowerCase() === email.toLowerCase())
    if (!candidate) throw new ApiError(404, "NOT_APPLIED", "You have not applied to this interview.")
    // Sandbox organization: every candidate behaves like the standing demo candidate (in memory; also persisted by later saves).
    const testLab = Boolean((await clientRepo.findById(tenantId).catch(() => null))?.isTestLab)
    if (testLab) candidate.demoAlwaysLive = true
    return { drive, round, candidate, testLab }
}

// Candidate-scoped - called once per detected proctoring event (tab
// switch, fullscreen exit, etc) while the candidate is in the interview
const uploadBase64ToS3 = async (base64Str, keyPrefix) => {
    if (!base64Str || typeof base64Str !== "string") return null
    try {
        const matches = base64Str.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/)
        const mimeType = matches ? matches[1] : "image/jpeg"
        const rawData = matches ? matches[2] : base64Str
        const buffer = Buffer.from(rawData, "base64")
        if (buffer.length === 0) return null

        const ext = mimeType.includes("png") ? "png" : "jpg"
        const unique = crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(6).toString("hex")
        const key = `${keyPrefix}-${Date.now()}-${unique}.${ext}`
        await uploadBuffer(PROCTOR_BUCKET, key, buffer, mimeType)
        return key
    } catch (err) {
        console.error("[client-service] proctor snapshot S3 upload failed:", err.message)
        return null
    }
}

// Candidate-scoped - called once per detected proctoring event (tab
// switch, fullscreen exit, etc) while the candidate is in the interview
// room. Snapshot proof is stored in S3/MinIO, preserving Mongo storage
// limits and avoiding multi-megabyte JSON payloads.
export const recordCandidateViolation = async (tenantId, email, driveId, roundNumber, reason, snapshot, screenSnapshot) => {
    const { drive, candidate } = await findOwnRosterEntry(tenantId, email, driveId, roundNumber)
    const companyFolder = sanitizePathSegment(tenantId)
    const roleFolder = sanitizePathSegment(drive.title || drive.roleCategory || "role")
    const interviewFolder = sanitizePathSegment(candidate.agentInterviewId || candidate.id)
    const basePrefix = `${companyFolder}/${roleFolder}/${interviewFolder}/proctor`
    const snapshotKey = await uploadBase64ToS3(snapshot, `${basePrefix}/webcam`)
    const screenSnapshotKey = await uploadBase64ToS3(screenSnapshot, `${basePrefix}/screen`)

    candidate.violations.push({
        reason,
        snapshot: snapshotKey || null,
        screenSnapshot: screenSnapshotKey || null,
        occurredAt: new Date(),
    })
    candidate.malpracticeFlags = (candidate.malpracticeFlags || 0) + 1
    await drive.save()
    return { malpracticeFlags: candidate.malpracticeFlags, violationCount: candidate.violations.length }
}

// --- Scheduling rules (docs: 10-candidate-portal-calendar-reschedule-and-ux-overhaul.md) -------------
const MINUTE = 60 * 1000
export const EARLY_ACCESS_MINUTES = 10        // the interview can be started this long before the slot
export const LATE_GRACE_MINUTES = 90          // ... and this long after it
export const RESCHEDULE_CUTOFF_MINUTES = 30   // rescheduling closes this long before the slot
// Local development / demos: set INTERVIEW_GATE_DISABLED=true to start an interview outside its window.
const gateDisabled = () => String(process.env.INTERVIEW_GATE_DISABLED || "").toLowerCase() === "true"

// Candidate-scoped - move the candidate's own slot. Allowed until 30 minutes before the current slot,
// and only to a future time inside the drive's window [startDate, expiryDate].
export const rescheduleCandidateSlot = async (tenantId, email, driveId, roundNumber, newSlot) => {
    const { drive, round, candidate } = await findOwnRosterEntry(tenantId, email, driveId, roundNumber)

    assertInterviewOpen(round, candidate)
    // The scheduling window is the round's configured deadline - not the original slot's start time - and the server
    // clock decides it, so refreshing the page or calling the API directly cannot extend it.
    if (closingOf(drive, round) < new Date() || drive.status === "ARCHIVED") {
        throw new ApiError(409, "SCHEDULING_WINDOW_CLOSED", "The scheduling deadline for this interview has passed, so it can no longer be rescheduled. Please contact the hiring team.")
    }
    if (["COMPLETED", "REJECTED"].includes(candidate.status)) {
        throw new ApiError(409, "NOT_RESCHEDULABLE", "This interview can no longer be rescheduled.")
    }
    if (!candidate.interviewSlot) {
        throw new ApiError(400, "NO_SLOT", "Please complete your application and choose a slot first.")
    }

    const current = new Date(candidate.interviewSlot)
    const now = Date.now()
    // Locked from 30 minutes before the slot until the start window has fully closed. A slot that was
    // missed altogether (past the grace period) can be moved again, as long as the drive is still open.
    const missed = now > current.getTime() + LATE_GRACE_MINUTES * MINUTE
    if (!missed && now >= current.getTime() - RESCHEDULE_CUTOFF_MINUTES * MINUTE) {
        throw new ApiError(400, "RESCHEDULE_LOCKED", "Rescheduling is only permitted up to 30 minutes prior to the scheduled slot.")
    }

    const requested = new Date(newSlot)
    if (Number.isNaN(requested.getTime()) || requested <= new Date()) {
        throw new ApiError(400, "INVALID_SLOT", "Please select a valid slot within the drive period (before expiry date).")
    }
    // Policy (hours in the org timezone, notice, blocked periods), capacity and no double booking. The old
    // place is released only once the new one is secured, so a failed reschedule keeps the original slot.
    const previous = candidate.interviewSlot
    const booking = await bookSlot({ drive, round, email, requested, previousSlot: previous })
    const slot = booking.slot
    candidate.interviewSlot = slot
    recordSlotEvent(candidate, "RESCHEDULED", { slot, previousSlot: previous || undefined })
    if (candidate.status === "INVITED") candidate.status = "SCHEDULED"
    try {
        await drive.save()
    } catch (err) {
        await booking.release()
        throw err
    }
    console.log(`[client-service] audit: candidate ${candidate.email} rescheduled drive ${drive._id} round ${roundNumber} from ${previous?.toISOString?.()} to ${slot.toISOString()}`)

    return {
        driveId: String(drive._id),
        roundNumber: Number(roundNumber),
        candidateStatus: candidate.status,
        interviewSlot: slot.toISOString(),
        message: "Interview slot rescheduled successfully.",
    }
}

// Candidate-scoped - marks the candidate's attempt on this round as done
// (whether they finished normally or were auto-terminated for too many
// proctoring violations), so it stops showing as startable in their room
// and HR sees it move out of "in progress".
export const completeCandidateInterview = async (tenantId, email, driveId, roundNumber) => {
    const { drive, round, candidate, testLab } = await findOwnRosterEntry(tenantId, email, driveId, roundNumber)
    // Applying moves a candidate to SCHEDULED, so an "only if INVITED" check never fired and finished
    // interviews stayed "upcoming" forever. Any live state becomes COMPLETED; an HR decision
    // (rejected / shortlisted) is never overwritten by the candidate finishing their attempt.
    // The standing demo candidate never leaves "live": finishing a run keeps it SCHEDULED with no attempt
    // date, so it stays startable and pinned (the report is still kept for the recruiter).
    // Test-lab candidates DO complete: their report is the whole point, and a Completed status is what makes the report fetch run.
    if (candidate.demoAlwaysLive && !testLab) return { status: candidate.status }
    // A session that broke before the candidate said a word (the interviewer left, the connection dropped, warnings ended it at once)
    // is not a finished interview. Marking it COMPLETED would lock the candidate out for good, so the record goes back to how it was
    // before they started, and the next start makes a fresh interview. If the conversation cannot be read, it is treated as finished.
    if (candidate.agentInterviewId && !["REJECTED", "SHORTLISTED"].includes(candidate.status)) {
        let lines = null
        try { lines = (await agentServiceClient.getTranscript(candidate.agentInterviewId)) || [] } catch { lines = null }
        if (lines && lines.length <= 2 && !lines.some((l) => l.speaker === "candidate")) {
            await persistAgentFields(tenantId, drive, round, candidate, { agentInterviewId: null, agentReport: null, attemptedDate: null, malpracticeFlags: 0, violations: [] })
            console.log(`[client-service] interview ${candidate.agentInterviewId} of ${candidate.email} ended before the candidate spoke: reopened instead of completed`)
            return { status: candidate.status, reopened: true }
        }
    }
    if (!["REJECTED", "SHORTLISTED"].includes(candidate.status)) candidate.status = "COMPLETED"
    candidate.attemptedDate = new Date()
    await drive.save()
    return { status: candidate.status }
}

// Candidate-scoped - bridges into the standalone AI-interview agent
// (workmate-iq-agent) right before the candidate joins the LiveKit room.
// Lazily creates (and caches) the agent-side role/candidate/interview so a
// candidate revisiting their room resumes the SAME interview instead of
// spawning a new one each time. Returns what the frontend needs to join
// the LiveKit room directly with the livekit-client SDK.
const agentRoleNameFor = (drive) => {
    // The agent detects role type (backend/frontend/blue_collar/...) by
    // keyword-matching free text (roles.py's ROLE_TYPE_KEYWORDS) - an
    // enum code like "BLUE_COLLAR" or "SOFTWARE_ENGINEERING" won't match
    // any of those phrases, so the drive's actual job title (e.g.
    // "Warehouse Loader", "Backend Engineer") has to go first, with the
    // category only as a fallback for a title that's just a company
    // codename or similarly unhelpful.
    // If HR explicitly picked "Blue Collar" as the category but the
    // free-text title itself doesn't happen to contain a matching
    // keyword (e.g. title is just "September Hiring Drive"), append a
    // guaranteed-matching phrase so the deliberate category choice
    // isn't silently lost to a "general" fallback.
    if (blueCollarLabel(drive.roleCategory)) return blueCollarLabel(drive.roleCategory)      // a specific profile (Watchman, Plumber...) picked by HR
    return drive.roleCategory === "BLUE_COLLAR" && !/field worker|warehouse|driver|electrician|plumber|welder|mechanic|labourer|laborer/i.test(drive.title || "")
        ? `${drive.title || "Field Worker"} (field worker)`
        : drive.title || drive.roleCategory
}

// True for the 404 workmate-iq-agent returns when a cached role/candidate/interview id
// references a row that no longer exists on its side (e.g. its database was reset or the
// candidate/drive was created against a different agent environment) - as opposed to a 404
// from some other cause, which should surface normally rather than trigger a silent recreate.
const isAgentIdNotFoundError = (err) => err?.status === 404

// Starting an interview makes several slow calls to the agent (role, candidate, resume, plan generation) while OTHER
// writers keep touching the same drive document - proctoring flags, recording chunks, the candidate's own actions.
// Saving the whole document afterwards then fails with a VersionError ("Something went wrong", and the interviewer is
// never sent in). So only the few fields this step owns are written, atomically, to exactly this candidate.
const persistAgentFields = async (tenantId, drive, round, candidate, fields, { driveFields = {}, onlyIfInterviewIs } = {}) => {
    const set = { ...driveFields }
    for (const [key, value] of Object.entries(fields)) set[`rounds.$[r].candidates.$[c].${key}`] = value
    if (!Object.keys(set).length) return { modifiedCount: 0, matchedCount: 0 }
    const candidateFilter = { "c.id": candidate.id }
    if (onlyIfInterviewIs !== undefined) candidateFilter["c.agentInterviewId"] = onlyIfInterviewIs     // null also matches "not set"
    return InterviewDrive.updateOne({ _id: drive._id, tenantId }, { $set: set },
        { arrayFilters: [{ "r.roundNumber": Number(round.roundNumber) }, candidateFilter], timestamps: false })
}

export const startAgentInterview = async (tenantId, email, driveId, roundNumber, chosenLanguage) => {
    const { drive, round, candidate } = await findOwnRosterEntry(tenantId, email, driveId, roundNumber)

    // A demo candidate (services/client-service/scripts/seed-demo-interview.js) is always presentable:
    // a finished run resets in place instead of locking the demo out until someone re-seeds it, and the
    // time-window check below never applies to it.
    let demoReset = false
    if (candidate.demoAlwaysLive && candidate.status === "COMPLETED") {
        Object.assign(candidate, { status: "SCHEDULED", agentInterviewId: null, agentReport: null, attemptedDate: null, malpracticeFlags: 0, violations: [] })
        demoReset = true
    } else if (candidate.status === "CLOSED") {
        throw new ApiError(409, "INTERVIEW_CLOSED", "This interview was closed when the round ended.")
    } else if (candidate.status === "REJECTED") {
        throw new ApiError(409, "APPLICATION_CLOSED", "This application is no longer active, so the interview can't be started.")
    } else if (candidate.status === "COMPLETED") {
        throw new ApiError(409, "INTERVIEW_ALREADY_COMPLETED", "This interview has already been completed, so it can't be started again.")
    }
    // Round-level access is enforced here, on the server: a round that is not live (not yet activated, completed,
    // closed) or a drive that is not active cannot be STARTED, whatever link or page the candidate came from.
    // A reload part-way through an interview that already started is let through (below).
    if (!candidate.demoAlwaysLive && !candidate.agentInterviewId) {
        if (drive.status !== "ACTIVE") throw new ApiError(409, "DRIVE_NOT_ACTIVE", "This interview is not open right now.")
        if (round.status !== "ACTIVE") throw new ApiError(409, "ROUND_NOT_OPEN", `Round ${round.roundNumber} is not open for interviews right now.`)
    }
    // Only inside the candidate's slot window - unless the interview was already started (a reload or
    // reconnect part-way through must never be locked out).
    if (!gateDisabled() && !candidate.demoAlwaysLive && !candidate.agentInterviewId && candidate.interviewSlot) {
        const slot = new Date(candidate.interviewSlot).getTime()
        const now = Date.now()
        if (now < slot - EARLY_ACCESS_MINUTES * MINUTE) {
            throw new ApiError(403, "TOO_EARLY", "Your interview hasn't opened yet. You can start it 10 minutes before your scheduled time.")
        }
        if (now > slot + LATE_GRACE_MINUTES * MINUTE) {
            throw new ApiError(403, "SLOT_EXPIRED", "Your scheduled slot has passed. Please reschedule to a new time.")
        }
    }

    if (!drive.agentRoleId) {
        const role = await agentServiceClient.createRole(agentRoleNameFor(drive))
        drive.agentRoleId = role.id
        await persistAgentFields(tenantId, drive, round, candidate, {}, { driveFields: { agentRoleId: role.id } })
    }

    if (!candidate.agentCandidateId) {
        const agentCandidate = await agentServiceClient.createCandidate(candidate.name, candidate.email)
        candidate.agentCandidateId = agentCandidate.id
        await persistAgentFields(tenantId, drive, round, candidate, { agentCandidateId: agentCandidate.id })

        if (candidate.resumeFilename) {
            try {
                const buffer = await getObjectBuffer(RESUMES_BUCKET, candidate.resumeFilename)
                await agentServiceClient.uploadResume(candidate.agentCandidateId, buffer, candidate.resumeOriginalName).catch((err) =>
                    console.error(`[client-service] agent resume upload failed for ${candidate.email}:`, err.message)
                )
            } catch (err) {
                console.error(`[client-service] resume fetch from S3 failed for ${candidate.email}:`, err.message)
            }
        }
    }

    let plan = null
    // HR's questions for this round (see utils/interviewQuestions.js for the rule).
    const hrQuestionsNow = resolveInterviewQuestions(round, drive)
    const interviewIdOnLoad = candidate.agentInterviewId || null      // what the database held when this request began
    if (candidate.agentInterviewId) {
        // Resuming a room the candidate already started (e.g. they reloaded the page) - the
        // interview already exists, so fetch its plan rather than trying to create a duplicate.
        // A 404 here means the cached interview id is stale (agent-side data was reset) -
        // fall through to the creation path below instead of silently sending a null plan.
        try {
            const existing = await agentServiceClient.getInterview(candidate.agentInterviewId)
            // Demo candidate only: once the previous run has ended on the agent, the demo starts a brand-new
            // interview instead of failing with "interview already COMPLETED" (or reusing a dead room).
            if (candidate.demoAlwaysLive && ["FINALIZING", "COMPLETED", "TERMINATED", "FAILED", "EXPIRED"].includes(existing?.status)) {
                candidate.agentInterviewId = null
                candidate.agentReport = null
                candidate.attemptedDate = null
                candidate.status = "SCHEDULED"
                demoReset = true
            } else if (hrQuestionsNow.length && NOT_STARTED.has(String(existing?.status || "").toUpperCase()) && !planMatchesHrQuestions(existing.plan, hrQuestionsNow)) {
                // Built before HR set (or changed) their questions and nothing has been said yet: start from a fresh plan.
                console.log(`[client-service] interview ${candidate.agentInterviewId} was planned before HR's current questions; rebuilding for ${candidate.email}`)
                candidate.agentInterviewId = null
            } else {
                plan = existing.plan
            }
        } catch (err) {
            if (!isAgentIdNotFoundError(err)) throw err
            console.warn(`[client-service] cached agentInterviewId ${candidate.agentInterviewId} no longer exists on the agent - recreating for ${candidate.email}`)
            candidate.agentInterviewId = null
        }
    }

    const questionsToSend = hrQuestionsNow
    // The language HR allows for this drive: the candidate's pick if it is allowed, otherwise HR's default.
    const policy = policyOf(drive)
    const language = startingLanguage(policy, isInterviewLanguage(chosenLanguage) ? chosenLanguage : (candidate.preferredLanguage !== "en" ? candidate.preferredLanguage : policy.defaultLanguage))
    // When HR wrote the questions, the interviewer asks those and nothing it invented.
    const org = await clientRepo.findById(tenantId).catch(() => null)
    const agentOptions = { displayRole: drive.title, companyName: org?.name, onlyHrQuestions: questionsToSend.length > 0, allowedLanguages: policy.allowed, allowLanguageSwitch: policy.allowSwitch }

    // What HR wants validated: the round's weighted skills (falls back to the drive's). Weights become priorities agent-side.
    const focusAreas = (round?.skillRubrics?.length ? round.skillRubrics : drive.skillRubrics || [])
        .map((s) => ({ name: s.name, weight: s.weight }))
        .filter((s) => s.name)

    if (!candidate.agentInterviewId) {
        let interview
        try {
            interview = await agentServiceClient.createInterview(candidate.agentCandidateId, drive.agentRoleId, 30, questionsToSend, focusAreas, agentOptions)
        } catch (err) {
            if (!isAgentIdNotFoundError(err)) throw err
            // The cached role and/or candidate id no longer exists on the agent side (its
            // database was reset independently of this one) - recreate both fresh rather than
            // leaving the candidate stuck on a permanently-broken cached reference, then retry
            // once. Not caching which of the two was actually missing since the agent's error
            // doesn't distinguish - recreating both is cheap and idempotent either way.
            console.warn(`[client-service] cached agentRoleId/agentCandidateId stale for drive ${drive._id} / ${candidate.email} - recreating`)
            const role = await agentServiceClient.createRole(agentRoleNameFor(drive))
            drive.agentRoleId = role.id
            const agentCandidate = await agentServiceClient.createCandidate(candidate.name, candidate.email)
            candidate.agentCandidateId = agentCandidate.id
            await persistAgentFields(tenantId, drive, round, candidate, { agentCandidateId: agentCandidate.id }, { driveFields: { agentRoleId: role.id } })
            interview = await agentServiceClient.createInterview(candidate.agentCandidateId, drive.agentRoleId, 30, questionsToSend, focusAreas, agentOptions)
        }
        candidate.agentInterviewId = interview.id
        plan = interview.plan
        // Claim the interview id only if nobody else has since (a double click, or two tabs, would otherwise create two
        // interviews and send the candidate into one the other request replaced).
        const claim = await persistAgentFields(tenantId, drive, round, candidate, {
            agentInterviewId: interview.id,
            ...(demoReset ? { status: candidate.status, agentReport: null, attemptedDate: null } : {}),
        }, { onlyIfInterviewIs: interviewIdOnLoad })
        if (claim.modifiedCount === 0) {
            const fresh = await InterviewDrive.findOne({ _id: drive._id, tenantId })
            const winner = fresh?.rounds?.find((r) => r.roundNumber === Number(round.roundNumber))?.candidates?.find((c) => c.id === candidate.id)
            if (winner?.agentInterviewId && winner.agentInterviewId !== interview.id) {
                console.warn(`[client-service] another request already started interview ${winner.agentInterviewId} for ${candidate.email}; using it`)
                candidate.agentInterviewId = winner.agentInterviewId
                plan = (await agentServiceClient.getInterview(winner.agentInterviewId)).plan
            }
        }
        if (language !== "en") {
            await agentServiceClient.setLanguage(candidate.agentInterviewId, language).catch((err) =>
                console.error(`[client-service] agent language set failed for ${candidate.email}:`, err.message)
            )
        }
    }

    // The candidate picked the interview language on the join screen: it applies to THIS interview, whatever they chose
    // when they applied. Remembered for next time. The agent refuses a change once the interview is under way, which is
    // fine - a candidate who is already talking changes language by asking the interviewer.
    if (isInterviewLanguage(chosenLanguage) && candidate.agentInterviewId) {
        await agentServiceClient.setLanguage(candidate.agentInterviewId, language).catch((err) =>
            console.warn(`[client-service] agent language set failed for ${candidate.email}:`, err.message)
        )
        if (language !== candidate.preferredLanguage) {
            await persistAgentFields(tenantId, drive, round, candidate, { preferredLanguage: language })
            candidate.preferredLanguage = language
        }
    }

    const session = await agentServiceClient.getCandidateToken(candidate.agentInterviewId)
    // The agent API could not dispatch the interviewer to the room (bad LiveKit credentials, network...). A
    // token to an empty room looks like "connected" but nobody ever joins, so fail loudly and let the
    // candidate retry.
    if (session.agent_dispatched === false) {
        throw new ApiError(503, "AGENT_UNAVAILABLE", "The AI interviewer could not be started right now. Please try again in a moment.")
    }
    // Only what the browser needs - never the agent plan's rubric fields (expected topics, competencies...).
    const questions = candidateSafeQuestions(plan)
    return { url: session.url, token: session.token, roomName: session.room_name, interviewId: candidate.agentInterviewId, questions }
}

// Candidate-scoped - called when the candidate ends their session (normal
// finish or proctoring auto-termination). Best-effort: if the agent
// service is unreachable, the interview still gets marked COMPLETED via
// completeCandidateInterview above, it just won't have an AI score/report.
// The agent builds its report in the background, so right after "complete" it is usually still PENDING/PROCESSING.
// Only a finished report is stored (a placeholder would show as "Not Yet Evaluated" forever); an unfinished one is
// picked up later by refreshPendingReports when HR opens the drive.
const REPORT_FINAL_STATES = new Set(["READY", "FAILED"])
const reportIsFinal = (report) => Boolean(report) && (REPORT_FINAL_STATES.has(report.report_status || report.status) || (report.final_score != null && report.content))

const storeAgentReport = async (tenantId, drive, round, candidate, report) => {
    if (!reportIsFinal(report) || (report.report_status || report.status) === "FAILED") return false
    await persistAgentFields(tenantId, drive, round, candidate, {
        agentReport: report, aiScore: Math.round(report.final_score || 0),
    })
    return true
}

export const completeAgentInterview = async (tenantId, email, driveId, roundNumber) => {
    const { drive, round, candidate } = await findOwnRosterEntry(tenantId, email, driveId, roundNumber)
    if (!candidate.agentInterviewId) return null

    await agentServiceClient.completeInterview(candidate.agentInterviewId)
    let report = null
    try { report = await agentServiceClient.getReport(candidate.agentInterviewId) } catch { /* not built yet - fetched later */ }
    if (report) await storeAgentReport(tenantId, drive, round, candidate, report)
    return report
}

// HR opens a drive: fetch reports for finished interviews that do not have one stored yet. Bounded and best-effort -
// the agent being slow or down must never break the drive page.
const REFRESH_LIMIT = 8
const refreshPendingReports = async (tenantId, drive, limit = REFRESH_LIMIT) => {
    const jobs = []
    for (const round of drive.rounds || []) {
        for (const candidate of round.candidates || []) {
            if (jobs.length >= limit) break
            if (!candidate.agentInterviewId || candidate.agentReport || !["COMPLETED", "REJECTED", "SHORTLISTED"].includes(candidate.status)) continue
            jobs.push({ round, candidate })
        }
    }
    // Bounded concurrency: a bulk fetch of a whole drive must not open 60 requests to the interviewer service at once.
    let next = 0
    const worker = async () => { while (next < jobs.length) { const job = jobs[next++]; await fetchOne(job) } }
    const fetchOne = async ({ round, candidate }) => {
        try {
            const report = await agentServiceClient.getReport(candidate.agentInterviewId)
            if (await storeAgentReport(tenantId, drive, round, candidate, report)) {
                candidate.agentReport = report
                candidate.aiScore = Math.round(report.final_score || 0)
            }
        } catch (err) {
            if (err?.status !== 404) console.warn("[client-service] report refresh failed:", err.message)
        }
    }
    await Promise.all(Array.from({ length: Math.min(jobs.length, 5) }, worker))
}

/**
 * Fetch the finished AI reports that were not stored yet, for one AI interview drive. Called when HR opens the drive, and when the
 * Results tab of a test that has this interview as its AI part is opened: the agent builds a report some minutes after the
 * interview, so it is rarely ready at the moment the candidate finishes. Best-effort, bounded, and at most once every 20 seconds
 * per drive, so a busy page never hammers the interviewer service.
 */
const recentlyChecked = new Map()
export const refreshDriveReports = async (driveId, { all = false } = {}) => {
    const key = String(driveId)
    if (process.env.NODE_ENV !== "test" && Date.now() - (recentlyChecked.get(key) || 0) < 20000) return
    recentlyChecked.set(key, Date.now())
    const drive = await InterviewDrive.findById(driveId)
    if (drive) await refreshPendingReports(String(drive.tenantId), drive, all ? 500 : REFRESH_LIMIT)
}

// Candidate-scoped - stores the candidate's own camera/mic recording of
// the session, captured client-side and uploaded once the interview ends.
// Best-effort by design (called from the same finish flow as
// completeCandidateInterview): a failed/skipped upload should never block
// the candidate from finishing their attempt.
export const saveCandidateRecording = async (tenantId, email, driveId, roundNumber, recordingFile) => {
    const { drive, candidate } = await findOwnRosterEntry(tenantId, email, driveId, roundNumber)
    if (!recordingFile) throw new ApiError(400, "RECORDING_REQUIRED", "A recording file is required.")

    // Recordings go straight to S3/MinIO (plan.md #11), not local disk -
    // recordingFilename stores the S3 object key.
    const ext = recordingFile.mimetype.includes("mp4") ? "mp4" : "webm"
    const companyFolder = sanitizePathSegment(tenantId)
    const roleFolder = sanitizePathSegment(drive.title || drive.roleCategory || "role")
    const interviewFolder = sanitizePathSegment(candidate.agentInterviewId || candidate.id)
    const recordingKey = `${companyFolder}/${roleFolder}/${interviewFolder}/recording/${Date.now()}.${ext}`
    try {
        await uploadBuffer(RECORDINGS_BUCKET, recordingKey, recordingFile.buffer, recordingFile.mimetype)
    } catch (err) {
        // Best-effort by design (see above): object storage being down must not surface as a server error to a
        // candidate who has just finished their interview. Report that nothing was stored and carry on.
        console.error(`[client-service] recording upload failed for ${email} (storage unreachable?):`, err.code || err.message)
        return { recordingFilename: candidate.recordingFilename || null, stored: false }
    }
    candidate.recordingFilename = recordingKey
    await drive.save()

    // Durable async job (plan.md #7) - the recording-processing worker picks
    // this up to transcode/derive metadata later; a failed enqueue must
    // never fail the candidate's upload, which already succeeded above.
    await enqueueRecordingProcessing({
        driveId: String(drive._id), roundNumber, candidateId: candidate.id,
        bucket: RECORDINGS_BUCKET, key: recordingKey,
    })

    return { recordingFilename: candidate.recordingFilename }
}

// Tenant-scoped (authenticated HR only) - the interview conversation for one candidate. The candidate is
// looked up inside the caller's own drive (never by a client-supplied agent id), so a recruiter can only ever
// read transcripts of candidates in their own organization.
export const getCandidateTranscript = async (tenantId, driveId, roundNumber, candidateId) => {
    if (!tenantId) throw new ApiError(403, "TENANT_REQUIRED", "Tenant context is missing.")
    requireValidObjectId(driveId, "DRIVE_NOT_FOUND", "Interview drive not found.")
    const drive = await InterviewDrive.findOne({ _id: driveId, tenantId })
    if (!drive) throw new ApiError(404, "DRIVE_NOT_FOUND", "Interview drive not found.")
    const round = drive.rounds?.find((r) => r.roundNumber === Number(roundNumber))
    if (!round) throw new ApiError(404, "ROUND_NOT_FOUND", "Round not found.")
    const candidate = round.candidates?.id(candidateId) || round.candidates?.find((c) => String(c._id) === candidateId || c.id === candidateId)
    if (!candidate) throw new ApiError(404, "CANDIDATE_NOT_FOUND", "Candidate not found.")
    if (!candidate.agentInterviewId) return []           // never started an AI interview
    try {
        const rows = await agentServiceClient.getTranscript(candidate.agentInterviewId)
        return (rows || []).map((row) => ({
            speaker: row.speaker, text: row.text, at: row.at || null,
            isFollowup: Boolean(row.is_followup), intent: row.intent || null,
        }))
    } catch (err) {
        if (err?.status === 404) return []                 // the agent no longer has it
        throw new ApiError(502, "TRANSCRIPT_UNAVAILABLE", "The transcript could not be loaded right now. Please try again.")
    }
}

// Tenant-scoped (authenticated HR only) - a candidate's resume filename is
// looked up from the drive's own roster rather than trusted from the URL,
// so a recruiter can never fetch a resume that isn't part of their tenant's
// drive/round/candidate triple.
export const streamCandidateResume = async (tenantId, driveId, roundNumber, candidateId, res) => {
    if (!tenantId) throw new ApiError(403, "TENANT_REQUIRED", "Tenant context is missing.")
    requireValidObjectId(driveId, "DRIVE_NOT_FOUND", "Interview drive not found.")
    const drive = await InterviewDrive.findOne({ _id: driveId, tenantId })
    if (!drive) throw new ApiError(404, "DRIVE_NOT_FOUND", "Interview drive not found.")
    const round = drive.rounds?.find((r) => r.roundNumber === Number(roundNumber))
    if (!round) throw new ApiError(404, "ROUND_NOT_FOUND", "Round not found.")
    const candidate = round.candidates?.id(candidateId) || round.candidates?.find((c) => String(c._id) === candidateId || c.id === candidateId)
    if (!candidate || !candidate.resumeFilename) throw new ApiError(404, "RESUME_NOT_FOUND", "No resume on file for this candidate.")

    let object
    try {
        object = await getObjectStream(RESUMES_BUCKET, candidate.resumeFilename)
    } catch {
        throw new ApiError(404, "RESUME_NOT_FOUND", "This resume file is no longer available.")
    }

    const rawName = candidate.resumeOriginalName || candidate.resumeFilename || "resume.pdf"
    const safeAscii = rawName.replace(/["\r\n\\]/g, "_").replace(/[^\x20-\x7E]/g, "") || "resume.pdf"
    const encoded = encodeURIComponent(rawName)
    res.setHeader("Content-Disposition", `attachment; filename="${safeAscii}"; filename*=UTF-8''${encoded}`)
    res.setHeader("Content-Type", object.contentType || "application/pdf")
    if (object.contentLength) res.setHeader("Content-Length", object.contentLength)
    object.stream.pipe(res)
}

export const streamCandidateViolationSnapshot = async (tenantId, driveId, roundNumber, candidateId, violationIndex, type, res) => {
    if (!tenantId) throw new ApiError(403, "TENANT_REQUIRED", "Tenant context is missing.")
    requireValidObjectId(driveId, "DRIVE_NOT_FOUND", "Interview drive not found.")
    const drive = await InterviewDrive.findOne({ _id: driveId, tenantId })
    if (!drive) throw new ApiError(404, "DRIVE_NOT_FOUND", "Interview drive not found.")
    const round = drive.rounds?.find((r) => r.roundNumber === Number(roundNumber))
    if (!round) throw new ApiError(404, "ROUND_NOT_FOUND", "Round not found.")
    const candidate = round.candidates?.id(candidateId) || round.candidates?.find((c) => String(c._id) === candidateId || c.id === candidateId)
    if (!candidate) throw new ApiError(404, "CANDIDATE_NOT_FOUND", "Candidate not found.")

    const violation = candidate.violations?.[Number(violationIndex)]
    if (!violation) throw new ApiError(404, "VIOLATION_NOT_FOUND", "Violation not found.")

    const key = type === "screen" ? violation.screenSnapshot : violation.snapshot
    if (!key) throw new ApiError(404, "SNAPSHOT_NOT_FOUND", "No snapshot available for this violation.")

    try {
        const object = await getObjectStream(PROCTOR_BUCKET, key)
        res.setHeader("Content-Type", object.contentType || "image/jpeg")
        if (object.contentLength) res.setHeader("Content-Length", object.contentLength)
        res.setHeader("Cache-Control", "public, max-age=86400")
        object.stream.pipe(res)
    } catch {
        throw new ApiError(404, "SNAPSHOT_NOT_FOUND", "Snapshot image file is no longer available.")
    }
}

// Tenant-scoped (authenticated HR only) - same ownership check as the
// resume download above. Uses res.sendFile (not res.download) so the
// browser's <video> element can play it inline with seek/scrub support
// rather than triggering a file download.
// HR is about to be given a streaming link: confirm the recording really is on file for this organization's candidate first.
export const assertRecordingExists = async (tenantId, driveId, roundNumber, candidateId, segment) => {
    if (!tenantId) throw new ApiError(403, "TENANT_REQUIRED", "Tenant context is missing.")
    requireValidObjectId(driveId, "DRIVE_NOT_FOUND", "Interview drive not found.")
    const drive = await InterviewDrive.findOne({ _id: driveId, tenantId }, { rounds: 1 }).lean()
    const round = drive?.rounds?.find((r) => r.roundNumber === Number(roundNumber))
    const candidate = round?.candidates?.find((c) => String(c._id) === candidateId || c.id === candidateId)
    if (!candidate) throw new ApiError(404, "CANDIDATE_NOT_FOUND", "Candidate not found.")
    const hasFile = segment
        ? candidate.recordings?.some((s) => s.recordingId === segment && s.key)
        : Boolean(candidate.recordingFilename || candidate.recordings?.some((s) => s.key))
    if (!hasFile) throw new ApiError(404, "RECORDING_NOT_FOUND", "No recording on file for this candidate.")
}

export const streamCandidateRecording = async (tenantId, driveId, roundNumber, candidateId, res, req = null) => {
    if (!tenantId) throw new ApiError(403, "TENANT_REQUIRED", "Tenant context is missing.")
    requireValidObjectId(driveId, "DRIVE_NOT_FOUND", "Interview drive not found.")
    const drive = await InterviewDrive.findOne({ _id: driveId, tenantId })
    if (!drive) throw new ApiError(404, "DRIVE_NOT_FOUND", "Interview drive not found.")
    const round = drive.rounds?.find((r) => r.roundNumber === Number(roundNumber))
    if (!round) throw new ApiError(404, "ROUND_NOT_FOUND", "Round not found.")
    const candidate = round.candidates?.id(candidateId) || round.candidates?.find((c) => String(c._id) === candidateId || c.id === candidateId)
    // Which stored file: a chosen capture segment (?segment=<recordingId>), else the one on file for the candidate,
    // else the first assembled segment. Only objects a finalize step verified are ever offered.
    const wanted = typeof req?.query?.segment === "string" ? req.query.segment : null
    const segmentKey = wanted && wanted !== "legacy"
        ? candidate?.recordings?.find((s) => s.recordingId === wanted)?.key
        : null
    const recordingKey = segmentKey || (wanted ? null : (candidate?.recordingFilename || candidate?.recordings?.find((s) => s.key)?.key))
    if (!candidate || !recordingKey) throw new ApiError(404, "RECORDING_NOT_FOUND", "No recording on file for this candidate.")

    const range = req?.headers?.range
    let object
    try {
        object = await getObjectStream(RECORDINGS_BUCKET, recordingKey, range)
    } catch {
        throw new ApiError(404, "RECORDING_NOT_FOUND", "This recording file is no longer available.")
    }

    res.setHeader("Content-Type", object.contentType || "video/webm")
    res.setHeader("Accept-Ranges", "bytes")
    if (object.contentRange) {
        res.status(206)
        res.setHeader("Content-Range", object.contentRange)
    }
    if (object.contentLength) res.setHeader("Content-Length", object.contentLength)
    object.stream.pipe(res)
}

// Shared by listDrives (paginated table) and exportDrivesCsv (full
// filtered dataset) so the two can never disagree on what "matching the
// filters" means - integration.md section 16 requires an export to
// contain exactly the filtered rows, not a separately-computed set.
const DRIVE_STATUSES = ["ACTIVE", "COMPLETED", "CLOSED", "DRAFT", "ARCHIVED"]
// "DELETED" is not a stored status: it is the filter that shows soft-deleted drives (everywhere else they are hidden).
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
// Query-string values can arrive as objects/arrays (?status[$ne]=x). Only plain strings are ever used in a query.
const asText = (value) => (typeof value === "string" ? value.trim().slice(0, 200) : "")
const asDate = (value) => { const d = new Date(asText(value)); return Number.isNaN(d.getTime()) ? null : d }

const buildDriveQuery = (tenantId, filters = {}) => {
    const query = { tenantId, deletedAt: null }
    const status = asText(filters.status).toUpperCase()
    if (status === "DELETED") query.deletedAt = { $ne: null }
    else if (status && status !== "ALL") {
        if (!DRIVE_STATUSES.includes(status)) throw new ApiError(400, "INVALID_FILTER", "Unknown status filter.")
        query.status = status
    }
    for (const field of ["department", "roleCategory", "experienceLevel"]) {
        const value = asText(filters[field])
        if (value) query[field] = value
    }
    const search = asText(filters.search)
    if (search) query.title = { $regex: escapeRegex(search), $options: "i" }
    const from = asDate(filters.createdFrom)
    const to = asDate(filters.createdTo)
    if (from || to) {
        query.createdAt = {}
        if (from) query.createdAt.$gte = from
        if (to) query.createdAt.$lte = to
    }
    return query
}

export const listDrives = async (tenantId, filters = {}) => {
    if (!tenantId) throw new ApiError(403, "TENANT_REQUIRED", "Tenant context is missing.")

    const query = buildDriveQuery(tenantId, filters)
    const page = Math.max(Number(filters.page) || 1, 1)
    const pageSize = Math.min(Math.max(Number(filters.pageSize) || 25, 1), 100)

    const [drives, total] = await Promise.all([
        InterviewDrive.find(query).sort({ createdAt: -1 }).skip((page - 1) * pageSize).limit(pageSize),
        InterviewDrive.countDocuments(query),
    ])

    return { items: drives, total, page, pageSize }
}

const DRIVE_CSV_EXPORT_CAP = 5000

export const exportDrivesCsv = async (tenantId, filters = {}) => {
    if (!tenantId) throw new ApiError(403, "TENANT_REQUIRED", "Tenant context is missing.")

    const query = buildDriveQuery(tenantId, filters)
    const drives = await InterviewDrive.find(query).sort({ createdAt: -1 }).limit(DRIVE_CSV_EXPORT_CAP)

    const header = ["Title", "Status", "Department", "Role Category", "Experience Level", "Candidates", "Passing Threshold", "Public Link", "Created", "Updated"]
    const lines = drives.map((d) => [
        d.title, d.status, d.department, d.roleCategory, d.experienceLevel,
        d.candidatesCount || d.rounds?.[0]?.candidates?.length || 0, d.passingThreshold,
        d.publicLink ? "Enabled" : "Disabled",
        d.createdAt.toISOString().slice(0, 10), d.updatedAt.toISOString().slice(0, 10),
    ].map(csvEscape).join(","))

    return [header.join(","), ...lines].join("\n")
}

// Results for one drive as CSV: one row per student, with PASS/FAIL against the drive's passing score. Only completed
// attempts get a result - an unattempted or in-progress student is shown as pending, never as a fail.
export const exportDriveResultsCsv = async (tenantId, driveId) => {
    if (!tenantId) throw new ApiError(403, "TENANT_REQUIRED", "Tenant context is missing.")
    requireValidObjectId(driveId, "DRIVE_NOT_FOUND", "Interview drive not found.")
    const drive = await InterviewDrive.findOne({ _id: driveId, tenantId })
    if (!drive) throw new ApiError(404, "DRIVE_NOT_FOUND", "Interview drive not found.")

    const header = ["Roll Number", "Name", "Email", "Branch", "Batch", "Status", "Score", "Result", "Integrity Flags", "Attempted On"]
    const lines = []
    for (const round of drive.rounds || []) {
        const passMark = round.passingThreshold || drive.passingThreshold || 70
        for (const c of round.candidates || []) {
            const done = c.status === "COMPLETED" && (c.aiScore > 0 || Boolean(c.agentReport))   // same rule as the portal: scored attempts only
            lines.push([
                c.rollNumber || "", c.name, c.email, c.branch || "", c.batch || "",
                c.status, done ? c.aiScore : "", done ? (c.aiScore >= passMark ? "PASS" : "FAIL") : "PENDING",
                c.malpracticeFlags || 0, c.attemptedDate ? new Date(c.attemptedDate).toISOString().slice(0, 10) : "",
            ].map(csvEscape).join(","))
        }
    }
    return { csv: [header.join(","), ...lines].join("\n"), title: drive.title }
}

export const getDriveById = async (tenantId, driveId) => {
    if (!tenantId) throw new ApiError(403, "TENANT_REQUIRED", "Tenant context is missing.")
    requireValidObjectId(driveId, "DRIVE_NOT_FOUND", "Interview drive not found.")

    const drive = await InterviewDrive.findOne({ _id: driveId, tenantId })
    if (!drive) throw new ApiError(404, "DRIVE_NOT_FOUND", "Interview drive not found.")
    const repaired = await repairRoundStatuses(drive)
    await refreshPendingReports(tenantId, repaired, 500).catch(() => {})

    // Best-effort invite-status enrichment (invite sent/opened, per
    // candidate) - communication-service being unreachable should never
    // break the drive detail page, it just means that column stays blank.
    const plain = repaired.toObject ? repaired.toObject() : repaired
    try {
        const statuses = await communicationServiceClient.getInviteStatusForDrive(String(drive._id), "CANDIDATE_INVITE")
        const byCandidateId = new Map((statuses || []).map((s) => [s.candidateId, s]))
        for (const round of plain.rounds || []) {
            for (const candidate of round.candidates || []) {
                const inviteStatus = byCandidateId.get(candidate.id)
                if (inviteStatus) {
                    candidate.inviteStatus = inviteStatus.status
                    candidate.inviteSentAt = inviteStatus.sentAt
                    candidate.inviteOpenedAt = inviteStatus.openedAt
                }
                if (candidate.violations?.length) {
                    candidate.violations = candidate.violations.map((v, vIdx) => ({
                        ...v,
                        snapshot: (v.snapshot && !v.snapshot.startsWith("/api/") && !v.snapshot.startsWith("data:"))
                            ? `/api/v1/drives/${drive._id}/rounds/${round.roundNumber}/candidates/${candidate.id}/violations/${vIdx}/snapshot`
                            : v.snapshot,
                        screenSnapshot: (v.screenSnapshot && !v.screenSnapshot.startsWith("/api/") && !v.screenSnapshot.startsWith("data:"))
                            ? `/api/v1/drives/${drive._id}/rounds/${round.roundNumber}/candidates/${candidate.id}/violations/${vIdx}/screen`
                            : v.screenSnapshot,
                    }))
                }
            }
        }
    } catch (err) {
        console.error("[client-service] invite-status lookup failed:", err.message)
    }
    return plain
}

export const addRoundToDrive = async (tenantId, driveId, roundData, ctx) => {
    if (!tenantId) throw new ApiError(403, "TENANT_REQUIRED", "Tenant context is missing.")
    requireValidObjectId(driveId, "DRIVE_NOT_FOUND", "Interview drive not found.")

    const drive = await InterviewDrive.findOne({ _id: driveId, tenantId })
    if (!drive) throw new ApiError(404, "DRIVE_NOT_FOUND", "Interview drive not found.")
    if (drive.status === "ARCHIVED") throw new ApiError(409, "ARCHIVED_DRIVE", "Archived drives cannot have new rounds.")
    assertHiringDrive(drive, "Adding a round")

    const nextRoundNum = (drive.rounds?.length || 0) + 1
    if (nextRoundNum > 4) throw new ApiError(400, "ROUND_LIMIT", "An interview drive can have a maximum of 4 rounds.")
    if (nextRoundNum > drive.totalRounds) throw new ApiError(400, "ROUND_LIMIT", `This drive is configured for ${drive.totalRounds} rounds.`)

    // A candidate already in an earlier round is being ADVANCED, not duplicated:
    // only repeats inside this batch are dropped, and advancing candidates keep
    // their identity data (see buildRosterEntry).
    const seenEmails = new Set()
    const seenPhones = new Set()
    const candidates = []
    const stubRound = { roundNumber: nextRoundNum, candidates: [] }
    for (const [index, candidate] of (roundData.candidates || []).entries()) {
        const normalized = normalizeCandidate(candidate, index)
        if (seenEmails.has(normalized.email) || (normalized.phone && seenPhones.has(normalized.phone))) continue
        seenEmails.add(normalized.email)
        if (normalized.phone) seenPhones.add(normalized.phone)
        candidates.push(buildRosterEntry(normalized, stubRound, drive))
    }

    const newRound = {
        roundNumber: nextRoundNum,
        title: roundData.title || `Round ${nextRoundNum}: Managerial & System Design`,
        type: roundData.type || "Managerial Round",
        status: "DRAFT",
        startDate: asDateOnly(roundData.startDate) || drive.startDate,
        expiryDate: asDateOnly(roundData.expiryDate) || drive.expiryDate,
        passingThreshold: roundData.passingThreshold || 75,
        interviewMode: normalizeInterviewMode(roundData.interviewMode),
        skillRubrics: roundData.skillRubrics || [],
        questionMode: roundData.questionMode || "PREBUILT",
        questionBankTitle: roundData.questionBankTitle,
        questionBankId: roundData.questionBankId || null,
        questions: roundData.questions || roundData.customQuestions || [],
        customQuestions: roundData.customQuestions || roundData.questions || [],
        candidates,
    }

    drive.rounds.push(newRound)
    if (newRound.status === "ACTIVE") drive.currentRound = newRound.roundNumber
    drive.candidatesCount = drive.rounds.reduce((total, round) => total + round.candidates.length, 0)
    if (drive.totalRounds < newRound.roundNumber) {
        drive.totalRounds = newRound.roundNumber
    }

    await drive.save()
    if (newRound.status === "ACTIVE") await inviteCandidates(tenantId, drive, candidates, ctx, newRound)
    return drive
}

// Candidates who have not finished their attempt in this round. Closing a round/drive with any of them
// still outstanding is a CLOSE, not a successful completion.
const PENDING_CANDIDATE_STATUSES = ["INVITED", "SCHEDULED"]
// Append-only record of scheduling events on a candidate (see slotHistory in the model).
const recordSlotEvent = (candidate, action, details = {}) => {
    if (!Array.isArray(candidate.slotHistory)) candidate.slotHistory = []
    candidate.slotHistory.push({ action, at: new Date(), ...details })
}

// The recruiter ended a round: every interview that has not been conducted is closed - whether it is scheduled for
// later or was never scheduled - and its reserved slot is given back. Interviews already finished (completed,
// shortlisted, rejected) are left exactly as they are. Returns the slots to release once the drive is saved.
// The backend enforces this: closed candidates are refused by every candidate-facing action below.
export const closePendingInterviews = (round, reason = "ROUND_ENDED", now = new Date()) => {
    const slotsToRelease = []
    for (const candidate of round?.candidates || []) {
        if (!PENDING_CANDIDATE_STATUSES.includes(candidate.status) || candidate.demoAlwaysLive) continue
        if (candidate.interviewSlot) slotsToRelease.push(candidate.interviewSlot)
        recordSlotEvent(candidate, "CLOSED", { slot: candidate.interviewSlot || undefined, reason })
        candidate.status = "CLOSED"
        candidate.closedAt = now
        candidate.closedReason = reason
    }
    return slotsToRelease
}

const assertInterviewOpen = (round, candidate) => {
    if (["COMPLETED", "CLOSED"].includes(round.status)) {
        throw new ApiError(409, "ROUND_CLOSED", "This round has ended, so this interview can no longer be joined or rescheduled.")
    }
    if (candidate?.status === "CLOSED") {
        throw new ApiError(409, "INTERVIEW_CLOSED", "This interview was closed when the round ended.")
    }
}

export const countUnfinishedCandidates = (round) =>
    (round?.candidates || []).filter((c) => PENDING_CANDIDATE_STATUSES.includes(c.status) && !c.demoAlwaysLive).length

// One rule for "the recruiter ended this": COMPLETED only when the work really finished, otherwise CLOSED.
// Asking for either value is allowed; the server decides which one is true (a "Close" click never claims
// a completion that did not happen, and an explicit CLOSED is always honoured).
export const resolveEndStatus = (requested, rounds) => {
    if (requested === "CLOSED") return "CLOSED"
    const live = (rounds || []).filter((r) => r && !["DRAFT", "PENDING"].includes(r.status))
    const unfinished = live.some((r) => r.status === "ACTIVE" && countUnfinishedCandidates(r) > 0)
    return unfinished ? "CLOSED" : "COMPLETED"
}

export const updateDriveStatus = async (tenantId, driveId, status, ctx = {}) => {
    if (!tenantId) throw new ApiError(403, "TENANT_REQUIRED", "Tenant context is missing.")
    requireValidObjectId(driveId, "DRIVE_NOT_FOUND", "Interview drive not found.")

    if (!["ACTIVE", "COMPLETED", "CLOSED", "DRAFT", "ARCHIVED"].includes(status)) {
        throw new ApiError(400, "INVALID_STATUS", "Invalid drive status.")
    }
    const drive = await InterviewDrive.findOne({ _id: driveId, tenantId })
    if (!drive) throw new ApiError(404, "DRIVE_NOT_FOUND", "Interview drive not found.")
    if (["COMPLETED", "CLOSED"].includes(status) && drive.status === "DRAFT") {
        throw new ApiError(409, "INVALID_TRANSITION", "A draft drive was never run, so it can't be completed or closed.")
    }
    const activatingDraft = drive.status === "DRAFT" && status === "ACTIVE"
    drive.status = ["COMPLETED", "CLOSED"].includes(status) ? resolveEndStatus(status, drive.rounds) : status
    const slotsToRelease = []
    if (drive.status === "CLOSED") {
        // Closing the drive closes the rounds still open; nothing is silently "completed".
        for (const r of drive.rounds || []) if (r.status === "ACTIVE") {
            r.status = resolveEndStatus("COMPLETED", [r])
            slotsToRelease.push(...closePendingInterviews(r))
        }
    } else if (drive.status === "COMPLETED") {
        for (const r of drive.rounds || []) if (r.status === "ACTIVE") {
            r.status = "COMPLETED"
            slotsToRelease.push(...closePendingInterviews(r))
        }
    }
    if (activatingDraft && drive.enablePublicLink && !drive.publicLink) drive.publicLink = generatePublicLink()
    if (activatingDraft) {
        const firstRound = drive.rounds?.find((round) => round.roundNumber === 1)
        if (firstRound) firstRound.status = "ACTIVE"
    }
    await drive.save()
    await Promise.all(slotsToRelease.map((slot) => releaseSlot(tenantId, slot).catch(() => {})))
    if (activatingDraft) await inviteCandidates(tenantId, drive, drive.rounds?.[0]?.candidates || [], ctx)
    return drive
}

/**
 * Delete a drive the organizer made by mistake. It is hidden from every list and closed to candidates, but nothing is destroyed:
 * its candidates, results and the invitations already sent (which are billed) stay, and it can be restored from the Deleted filter.
 */
export const deleteDrive = async (tenantId, driveId, actor = null) => {
    if (!tenantId) throw new ApiError(403, "TENANT_REQUIRED", "Tenant context is missing.")
    requireValidObjectId(driveId, "DRIVE_NOT_FOUND", "Interview drive not found.")
    const drive = await InterviewDrive.findOne({ _id: driveId, tenantId })
    if (!drive) throw new ApiError(404, "DRIVE_NOT_FOUND", "Interview drive not found.")
    if (drive.deletedAt) return drive
    drive.statusBeforeDelete = drive.status
    drive.status = "ARCHIVED"
    drive.deletedAt = new Date()
    drive.deletedBy = actor ? String(actor).slice(0, 120) : null
    await drive.save()
    return drive
}

export const restoreDrive = async (tenantId, driveId) => {
    if (!tenantId) throw new ApiError(403, "TENANT_REQUIRED", "Tenant context is missing.")
    requireValidObjectId(driveId, "DRIVE_NOT_FOUND", "Interview drive not found.")
    const drive = await InterviewDrive.findOne({ _id: driveId, tenantId })
    if (!drive) throw new ApiError(404, "DRIVE_NOT_FOUND", "Interview drive not found.")
    if (!drive.deletedAt) return drive
    drive.status = drive.statusBeforeDelete && drive.statusBeforeDelete !== "ARCHIVED" ? drive.statusBeforeDelete : "CLOSED"
    drive.deletedAt = null; drive.deletedBy = null; drive.statusBeforeDelete = null
    await drive.save()
    return drive
}

export const updateRoundStatus = async (tenantId, driveId, roundNumber, status, ctx = {}) => {
    if (!tenantId) throw new ApiError(403, "TENANT_REQUIRED", "Tenant context is missing.")
    requireValidObjectId(driveId, "DRIVE_NOT_FOUND", "Interview drive not found.")
    if (!['ACTIVE', 'COMPLETED', 'CLOSED', 'DRAFT', 'PENDING'].includes(status)) {
        throw new ApiError(400, "INVALID_STATUS", "Invalid round status.")
    }

    const drive = await InterviewDrive.findOne({ _id: driveId, tenantId })
    if (!drive) throw new ApiError(404, "DRIVE_NOT_FOUND", "Interview drive not found.")
    if (drive.status === "ARCHIVED") throw new ApiError(409, "ARCHIVED_DRIVE", "Archived drives cannot be activated.")
    const round = drive.rounds?.find((item) => item.roundNumber === Number(roundNumber))
    if (!round) throw new ApiError(404, "ROUND_NOT_FOUND", "Interview round not found.")

    const activating = status === 'ACTIVE' && round.status !== 'ACTIVE'
    const previousRound = drive.rounds?.find((item) => item.roundNumber === Number(roundNumber) - 1)
    const previousRoundReady = drive.status !== 'DRAFT' && previousRound && ['COMPLETED', 'CLOSED'].includes(previousRound.status)
    if (activating && previousRound && !previousRoundReady) {
        throw new ApiError(409, "PREVIOUS_ROUND_REQUIRED", `Complete Round ${previousRound.roundNumber} before activating Round ${round.roundNumber}.`)
    }
    if (['COMPLETED', 'CLOSED'].includes(status) && round.status !== 'ACTIVE') {
        throw new ApiError(409, "INVALID_TRANSITION", "Only a live round can be completed or closed.")
    }
    round.status = ['COMPLETED', 'CLOSED'].includes(status) ? resolveEndStatus(status, [round]) : status
    const slotsToRelease = ['COMPLETED', 'CLOSED'].includes(round.status) ? closePendingInterviews(round) : []
    if (activating) {
        drive.currentRound = round.roundNumber
        if (drive.status === 'DRAFT') {
            drive.status = 'ACTIVE'
            if (drive.enablePublicLink && !drive.publicLink) drive.publicLink = generatePublicLink()
        }
    }
    await drive.save()
    await Promise.all(slotsToRelease.map((slot) => releaseSlot(tenantId, slot).catch(() => {})))
    if (activating) await inviteCandidates(tenantId, drive, round.candidates || [], ctx, round)
    return drive
}

export const updateRound = async (tenantId, driveId, roundNumber, roundData) => {
    if (!tenantId) throw new ApiError(403, "TENANT_REQUIRED", "Tenant context is missing.")
    requireValidObjectId(driveId, "DRIVE_NOT_FOUND", "Interview drive not found.")

    const drive = await InterviewDrive.findOne({ _id: driveId, tenantId })
    if (!drive) throw new ApiError(404, "DRIVE_NOT_FOUND", "Interview drive not found.")
    if (drive.status === "ARCHIVED") throw new ApiError(409, "ARCHIVED_DRIVE", "Archived drives cannot be edited.")
    const round = drive.rounds?.find((item) => item.roundNumber === Number(roundNumber))
    if (!round) throw new ApiError(404, "ROUND_NOT_FOUND", "Interview round not found.")

    if (Number(roundNumber) === 1 && roundData.driveDetails) {
        const details = roundData.driveDetails
        if (details.title) drive.title = String(details.title).trim()
        if (details.roleCategory) drive.roleCategory = String(details.roleCategory).trim()
        if (details.department) drive.department = String(details.department).trim()
        if (details.experienceLevel) drive.experienceLevel = String(details.experienceLevel).trim()
        if (details.roundType) drive.roundType = String(details.roundType).trim()
        if (details.languagePolicy) drive.languagePolicy = cleanLanguagePolicy(details.languagePolicy)
        if (details.totalRounds) drive.totalRounds = Math.min(Math.max(Number(details.totalRounds) || drive.totalRounds, drive.rounds.length), 4)
        if (details.startDate) drive.startDate = parseDateOnly(details.startDate) || drive.startDate
        if (details.expiryDate) {
            drive.expiryDate = parseDateOnly(details.expiryDate) || drive.expiryDate
            round.expiryDate = drive.expiryDate
        }
    }

    if (roundData.communicationSettings !== undefined) drive.communicationSettings = roundData.communicationSettings
    if (roundData.enablePublicLink !== undefined) drive.enablePublicLink = Boolean(roundData.enablePublicLink)

    const candidates = (roundData.candidates || round.candidates || []).map((candidate, index) =>
        buildRosterEntry(normalizeCandidate(candidate, index), round, drive))
    round.title = String(roundData.title || round.title).trim()
    round.type = String(roundData.type || round.type).trim()
    round.startDate = asDateOnly(roundData.startDate) || round.startDate || drive.startDate
    round.expiryDate = asDateOnly(roundData.expiryDate) || round.expiryDate
    round.passingThreshold = Number(roundData.passingThreshold) || round.passingThreshold
    if (roundData.interviewMode !== undefined) round.interviewMode = normalizeInterviewMode(roundData.interviewMode)
    round.questionBankTitle = roundData.questionBankTitle || round.questionBankTitle
    if (roundData.questionBankId !== undefined) round.questionBankId = roundData.questionBankId
    if (Array.isArray(roundData.questions)) round.questions = roundData.questions
    round.skillRubrics = roundData.skillRubrics || round.skillRubrics
    round.customQuestions = roundData.customQuestions || roundData.customQuestionsList || roundData.questions || round.customQuestions
    // Round 1 is mirrored on the drive: keep the mirror equal to what HR just saved (including "none"), so removing
    // every question does not make the old drive-level list reappear.
    if (Number(roundNumber) === 1 && Array.isArray(roundData.questions)) {
        drive.questions = round.questions
        drive.customQuestionsList = round.customQuestions
    }
    round.candidates = candidates
    if (drive.status === 'DRAFT' || round.status !== 'ACTIVE') round.status = 'DRAFT'
    drive.candidatesCount = drive.rounds.reduce((total, item) => total + item.candidates.length, 0)
    await drive.save()
    return drive
}

// Persists a shortlist/reject/etc. decision on one candidate inside one
// round - previously this only ever happened in frontend-only state
// (CandidateDetailModal's onStatusChange callback), so refreshing the page
// silently reverted the decision. Uses Mongo's positional operators to
// update the exact embedded candidate without touching sibling rounds.
export const updateCandidateStatus = async (tenantId, driveId, roundNumber, candidateId, status) => {
    if (!tenantId) throw new ApiError(403, "TENANT_REQUIRED", "Tenant context is missing.")
    requireValidObjectId(driveId, "DRIVE_NOT_FOUND", "Interview drive not found.")
    if (!["INVITED", "SHORTLISTED", "COMPLETED", "REJECTED"].includes(status)) {
        throw new ApiError(400, "INVALID_STATUS", "Invalid candidate status.")
    }
    if (["SHORTLISTED", "REJECTED"].includes(status)) {
        assertHiringDrive(await InterviewDrive.findOne({ _id: driveId, tenantId }).select("driveKind"), "Shortlisting or rejecting")
    }

    const drive = await InterviewDrive.findOneAndUpdate(
        { _id: driveId, tenantId, "rounds.roundNumber": Number(roundNumber), "rounds.candidates.id": candidateId },
        { $set: { "rounds.$[round].candidates.$[candidate].status": status } },
        {
            new: true,
            arrayFilters: [{ "round.roundNumber": Number(roundNumber) }, { "candidate.id": candidateId }],
        }
    )
    if (!drive) throw new ApiError(404, "CANDIDATE_NOT_FOUND", "Candidate not found in this round.")
    return drive
}

export const updateCandidate = async (tenantId, driveId, roundNumber, candidateId, data) => {
    if (!tenantId) throw new ApiError(403, "TENANT_REQUIRED", "Tenant context is missing.")
    requireValidObjectId(driveId, "DRIVE_NOT_FOUND", "Interview drive not found.")

    const drive = await InterviewDrive.findOne({ _id: driveId, tenantId })
    if (!drive) throw new ApiError(404, "DRIVE_NOT_FOUND", "Interview drive not found.")
    const round = drive.rounds.find((item) => item.roundNumber === Number(roundNumber))
    const candidate = round?.candidates.find((item) => item.id === candidateId)
    if (!candidate) throw new ApiError(404, "CANDIDATE_NOT_FOUND", "Candidate not found in this round.")

    const normalized = normalizeCandidate({ ...data, id: candidateId }, 0)
    const { name, email } = normalized
    const duplicate = round.candidates.some((item) => item.id !== candidateId && item.email.toLowerCase() === email)
    if (duplicate) throw new ApiError(409, "DUPLICATE_CANDIDATE", "Another candidate in this round already uses that email.")

    candidate.name = name
    candidate.email = email
    candidate.phone = normalized.phone
    candidate.exp = normalized.exp
    await drive.save()
    return drive
}

export const removeCandidate = async (tenantId, driveId, roundNumber, candidateId) => {
    if (!tenantId) throw new ApiError(403, "TENANT_REQUIRED", "Tenant context is missing.")
    requireValidObjectId(driveId, "DRIVE_NOT_FOUND", "Interview drive not found.")

    const drive = await InterviewDrive.findOne({ _id: driveId, tenantId })
    if (!drive) throw new ApiError(404, "DRIVE_NOT_FOUND", "Interview drive not found.")
    const round = drive.rounds.find((item) => item.roundNumber === Number(roundNumber))
    if (!round?.candidates.some((item) => item.id === candidateId)) {
        throw new ApiError(404, "CANDIDATE_NOT_FOUND", "Candidate not found in this round.")
    }
    round.candidates = round.candidates.filter((item) => item.id !== candidateId)
    drive.candidatesCount = drive.rounds.reduce((total, item) => total + item.candidates.length, 0)
    await drive.save()
    return drive
}

// Flattens every candidate across every round of every drive for this
// tenant into one searchable/filterable/paginated list - computed with a
// single aggregation pipeline rather than downloading every drive to the
// browser and flattening it there.
// Shared by listAllCandidates (paginated table) and exportCandidatesCsv
// (full filtered dataset) so the two can never drift on what "matching the
// filters" means - integration.md section 16 requires the export to
// contain exactly the filtered rows, not a separately-computed set.
const buildCandidatePipeline = (tenantId, { search, status, department } = {}) => {
    const matchCandidate = {}
    if (status && status !== "ALL") matchCandidate["candidate.status"] = status
    if (search) {
        // Escaped: the search box is free text and must never be interpreted as a pattern. Matches name, email and (for
        // college rosters) roll number.
        const rx = { $regex: String(search).slice(0, 80).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" }
        matchCandidate.$or = [{ "candidate.name": rx }, { "candidate.email": rx }, { "candidate.rollNumber": rx }]
    }
    if (department) matchCandidate["department"] = department

    return [
        { $match: { tenantId, deletedAt: null } },
        { $unwind: "$rounds" },
        { $unwind: "$rounds.candidates" },
        {
            $project: {
                driveId: "$_id",
                driveTitle: "$title",
                department: "$department",
                roundNumber: "$rounds.roundNumber",
                roundTitle: "$rounds.title",
                passingThreshold: { $ifNull: ["$rounds.passingThreshold", "$passingThreshold"] },
                candidate: "$rounds.candidates",
            },
        },
        ...(Object.keys(matchCandidate).length ? [{ $match: matchCandidate }] : []),
    ]
}

export const listAllCandidates = async (tenantId, { search, status, department, page = 1, limit = 25 } = {}) => {
    if (!tenantId) throw new ApiError(403, "TENANT_REQUIRED", "Tenant context is missing.")

    const pageNum = Math.max(Number(page) || 1, 1)
    const pageSize = Math.min(Math.max(Number(limit) || 25, 1), 100)
    const basePipeline = buildCandidatePipeline(tenantId, { search, status, department })

    const [items, totalResult] = await Promise.all([
        InterviewDrive.aggregate([
            ...basePipeline,
            { $sort: { "candidate.attemptedDate": -1, _id: -1 } },
            { $skip: (pageNum - 1) * pageSize },
            { $limit: pageSize },
        ]),
        InterviewDrive.aggregate([...basePipeline, { $count: "total" }]),
    ])

    return { items, total: totalResult[0]?.total || 0, page: pageNum, pageSize }
}

const CSV_EXPORT_CAP = 5000


// Streams the SAME filtered dataset listAllCandidates would page through,
// as CSV - never "fetch everything, filter on the frontend" (section 16).
// Capped at CSV_EXPORT_CAP rows as a safety valve against an unbounded
// export request; large tenants should narrow filters rather than pull
// every candidate they've ever had in one file.
export const exportCandidatesCsv = async (tenantId, filters = {}) => {
    if (!tenantId) throw new ApiError(403, "TENANT_REQUIRED", "Tenant context is missing.")

    const basePipeline = buildCandidatePipeline(tenantId, filters)
    const rows = await InterviewDrive.aggregate([
        ...basePipeline,
        { $sort: { "candidate.attemptedDate": -1, _id: -1 } },
        { $limit: CSV_EXPORT_CAP },
    ])

    const header = ["Name", "Email", "Phone", "Experience", "Department", "Drive", "Round", "Status", "AI Score", "Attempted Date", "Roll Number", "Branch", "Batch"]
    const lines = rows.map((r) => [
        r.candidate.name, r.candidate.email, r.candidate.phone || "", r.candidate.exp || "",
        r.department || "", r.driveTitle, r.roundTitle, r.candidate.status,
        r.candidate.aiScore ?? "", r.candidate.attemptedDate ? new Date(r.candidate.attemptedDate).toISOString().slice(0, 10) : "",
        r.candidate.rollNumber || "", r.candidate.branch || "", r.candidate.batch || "",
    ].map(csvEscape).join(","))

    return [header.join(","), ...lines].join("\n")
}

// Powers both dashboard-service's per-organization dashboard (which used to
// return hardcoded zeros - see backend.md's "Organization + Dashboard
// services only" scoping note, now that this drive/candidate data actually
// exists) and the Reports page's KPI/funnel/breakdown widgets. One
// aggregation pass over every candidate in every round of every drive for
// this tenant, rather than each caller re-deriving its own slice.
export const getTenantReport = async (tenantId, { days = 30 } = {}) => {
    if (!tenantId) throw new ApiError(403, "TENANT_REQUIRED", "Tenant context is missing.")

    const [drives, candidateRows] = await Promise.all([
        InterviewDrive.find({ tenantId, deletedAt: null }).select("status department createdAt").lean(),
        InterviewDrive.aggregate([
            { $match: { tenantId, deletedAt: null } },
            { $unwind: "$rounds" },
            { $unwind: "$rounds.candidates" },
            {
                $project: {
                    department: "$department",
                    status: "$rounds.candidates.status",
                    aiScore: "$rounds.candidates.aiScore",
                    attemptedDate: "$rounds.candidates.attemptedDate",
                },
            },
        ]),
    ])

    const totalDrives = drives.length
    const activeDrives = drives.filter((d) => d.status === "ACTIVE").length

    const now = new Date()
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1)
    const candidatesThisMonth = candidateRows.filter((c) => c.attemptedDate && new Date(c.attemptedDate) >= startOfMonth).length
    const interviewsDone = candidateRows.filter((c) => c.status !== "INVITED").length
    const scored = candidateRows.filter((c) => c.aiScore > 0)
    const averageScore = scored.length ? Math.round(scored.reduce((acc, c) => acc + c.aiScore, 0) / scored.length) : 0

    const totalCandidates = candidateRows.length
    const stageCount = (predicate) => candidateRows.filter(predicate).length
    const pct = (n) => (totalCandidates ? Math.round((n / totalCandidates) * 100) : 0)
    const invited = totalCandidates
    const completedCount = stageCount((c) => c.status !== "INVITED")
    const shortlistedCount = stageCount((c) => c.status === "SHORTLISTED")
    const rejectedCount = stageCount((c) => c.status === "REJECTED")
    const pipeline = totalCandidates === 0 ? [] : [
        { key: "invited", label: "Invited", count: invited, percentage: 100, colorVariant: "neutral" },
        { key: "completed", label: "Completed Interview", count: completedCount, percentage: pct(completedCount), colorVariant: "cyan" },
        { key: "shortlisted", label: "Shortlisted", count: shortlistedCount, percentage: pct(shortlistedCount), colorVariant: "primary" },
        { key: "rejected", label: "Rejected", count: rejectedCount, percentage: pct(rejectedCount), colorVariant: "neutral" },
    ]

    const scoreBuckets = [
        { bucket: "0-40", min: 0, max: 40 },
        { bucket: "41-60", min: 41, max: 60 },
        { bucket: "61-75", min: 61, max: 75 },
        { bucket: "76-90", min: 76, max: 90 },
        { bucket: "91-100", min: 91, max: 100 },
    ]
    const scoreDistribution = scoreBuckets.map(({ bucket, min, max }) => ({
        bucket,
        count: scored.filter((c) => c.aiScore >= min && c.aiScore <= max).length,
    }))

    const departmentTotals = new Map()
    for (const row of candidateRows) {
        const dept = row.department || "Unspecified"
        departmentTotals.set(dept, (departmentTotals.get(dept) || 0) + 1)
    }
    const departmentBreakdown = [...departmentTotals.entries()]
        .map(([department, count]) => ({ department, count, percentage: pct(count) }))
        .sort((a, b) => b.count - a.count)

    const trendWindowStart = new Date(Date.now() - Number(days) * 24 * 60 * 60 * 1000)
    const dayBuckets = new Map()
    for (const row of candidateRows) {
        if (!row.attemptedDate || new Date(row.attemptedDate) < trendWindowStart) continue
        const day = new Date(row.attemptedDate).toISOString().slice(0, 10)
        dayBuckets.set(day, (dayBuckets.get(day) || 0) + 1)
    }
    const interviewTrend = [...dayBuckets.entries()].map(([date, count]) => ({ date, count }))

    return {
        summary: { totalDrives, activeDrives, candidatesThisMonth, interviewsDone, averageScore, totalCandidates },
        pipeline,
        scoreDistribution,
        departmentBreakdown,
        interviewTrend,
    }
}

// Sends a recruiter-triggered CONGRATULATIONS/REJECTION communication to a
// bulk selection of candidates using the organization's own edited
// NotificationTemplate (Templates page), and - for REJECTION only - moves
// each candidate to REJECTED once the decision is made. Communication
// delivery is best-effort per candidate (one slow/failed send must never
// stop the rest of the batch or the status update the recruiter asked
// for), but every attempt is recorded on the candidate for audit/duplicate
// visibility (integration.md section 32/52).
export const communicateWithCandidates = async (tenantId, driveId, roundNumber, { candidateIds, purpose, templateId, idempotencyKey, requestedBy }, ctx) => {
    if (!tenantId) throw new ApiError(403, "TENANT_REQUIRED", "Tenant context is missing.")
    requireValidObjectId(driveId, "DRIVE_NOT_FOUND", "Interview drive not found.")
    if (!Array.isArray(candidateIds) || candidateIds.length === 0) {
        throw new ApiError(400, "MISSING_CANDIDATES", "At least one candidate must be selected.")
    }
    if (!["INVITATION", "CONGRATULATIONS", "REJECTION"].includes(purpose)) {
        throw new ApiError(400, "INVALID_PURPOSE", "purpose must be INVITATION, CONGRATULATIONS or REJECTION.")
    }

    const drive = await InterviewDrive.findOne({ _id: driveId, tenantId })
    if (!drive) throw new ApiError(404, "DRIVE_NOT_FOUND", "Interview drive not found.")
    assertHiringDrive(drive, "Congratulation and rejection messages")
    const round = drive.rounds.find((r) => r.roundNumber === Number(roundNumber))
    if (!round) throw new ApiError(404, "ROUND_NOT_FOUND", "Round not found on this drive.")

    const idClauses = [{ templateId }]
    if (/^[0-9a-fA-F]{24}$/.test(templateId)) idClauses.push({ _id: templateId })
    const template = await NotificationTemplate.findOne({ tenantId, $or: idClauses })
    if (!template) throw new ApiError(404, "TEMPLATE_NOT_FOUND", "Communication template not found.")
    if (template.type !== "EMAIL" && template.type !== "WHATSAPP") {
        throw new ApiError(400, "TEMPLATE_NOT_SENDABLE", "Call templates are scripts for manual use and cannot be auto-sent.")
    }

    const sampleVariables = Object.fromEntries(TEMPLATE_VARIABLE_KEYS.map((k) => [k, ""]))
    const unknown = unresolvedPlaceholders([template.subject, template.body], sampleVariables)
    if (unknown.length) {
        throw new ApiError(422, "TEMPLATE_PLACEHOLDERS", `This template uses placeholders that can't be filled: ${unknown.map((k) => `{{${k}}}`).join(", ")}. Edit the template and try again.`)
    }

    const org = await clientRepo.findById(tenantId).catch(() => null)
    // Selected candidates move on through their candidate portal (they already have an account and a resume on
    // file); the public apply link only ever opens Round 1, so it is not what a selection message points to.
    // Round 1 invitations and rejections point at the public apply link; anything that follows a first round is
    // reached through the candidate portal.
    const reachedViaPortal = purpose === "CONGRATULATIONS" || (purpose === "INVITATION" && Number(roundNumber) > 1)
    const interviewLink = reachedViaPortal
        ? buildFrontendUrl("/candidate/room")
        : (drive.publicLink ? buildFrontendUrl(`/apply/${drive.publicLink}`) : "")
    if (purpose === "INVITATION" && !interviewLink) {
        throw new ApiError(409, "NO_INTERVIEW_LINK", "This drive has no public link, so there is nothing to invite candidates to.")
    }
    const expiryDate = formatEmailDate(round.expiryDate)

    const candidates = round.candidates.filter((c) => candidateIds.includes(c.id))
    if (candidates.length === 0) throw new ApiError(404, "CANDIDATE_NOT_FOUND", "None of the selected candidates were found in this round.")

    const key = typeof idempotencyKey === "string" && /^[\w-]{8,80}$/.test(idempotencyKey) ? idempotencyKey : undefined
    const { toSend, skipped } = planDispatch(candidates, { purpose, channel: template.type, idempotencyKey: key })
    const roundFilter = { "r.roundNumber": Number(roundNumber) }
    const path = "rounds.$[r].candidates.$[c].communications"
    const results = skipped.map(({ candidate, reason }) => ({
        candidateId: candidate.id, name: candidate.name, status: "SKIPPED", reason, message: SKIP_MESSAGES[reason],
    }))

    for (const candidate of toSend) {
        const recipient = template.type === "EMAIL" ? candidate.email : candidate.phone
        const entryId = new mongoose.Types.ObjectId()
        const entry = { _id: entryId, purpose, channel: template.type, templateId: String(template._id), sentAt: new Date(), idempotencyKey: key, requestedBy: requestedBy ? String(requestedBy).slice(0, 120) : undefined }
        const candidateFilter = { "c.id": candidate.id }

        if (!recipient) {
            await InterviewDrive.updateOne({ _id: drive._id, tenantId }, { $push: { [path]: { ...entry, status: "FAILED", error: "NO_CONTACT" } } },
                { arrayFilters: [roundFilter, candidateFilter] })
            results.push({ candidateId: candidate.id, name: candidate.name, status: "FAILED", reason: "NO_CONTACT", message: "This candidate has no contact detail for this channel." })
            continue
        }

        // Claim the send AND record the hiring decision in one atomic write, before anything is emailed:
        //  - no active message of this kind may exist (two simultaneous requests cannot both send), and
        //  - the candidate must not already hold the opposite decision (a concurrent select/reject cannot both win).
        // If the write fails nothing is sent; the email only ever follows a persisted decision.
        // An invitation records no hiring decision; it only needs the duplicate guard.
        const oppositeStatus = purpose === "REJECTION" ? "SHORTLISTED" : "REJECTED"
        const decision = purpose === "REJECTION" ? "REJECTED" : purpose === "CONGRATULATIONS" ? "SHORTLISTED" : null
        const claim = await InterviewDrive.updateOne({ _id: drive._id, tenantId }, {
            $push: { [path]: { ...entry, status: "QUEUED" } },
            ...(decision ? { $set: { "rounds.$[r].candidates.$[c].status": decision } } : {}),
        }, {
            arrayFilters: [roundFilter, {
                ...candidateFilter,
                ...(decision ? { "c.status": { $ne: oppositeStatus } } : {}),
                "c.communications": { $not: { $elemMatch: { purpose, channel: template.type, status: { $in: ACTIVE_STATUSES } } } },
            }],
            timestamps: false,       // otherwise the drive's updatedAt is always "modified" and a lost claim looks like a win
        })
        if (claim.modifiedCount === 0) {
            const fresh = await InterviewDrive.findOne({ _id: drive._id, tenantId }, { rounds: 1 }).lean()
            const current = fresh?.rounds?.find((r) => r.roundNumber === Number(roundNumber))?.candidates?.find((c) => c.id === candidate.id)
            const reason = current?.status === oppositeStatus ? (purpose === "REJECTION" ? "ALREADY_SELECTED" : "ALREADY_REJECTED") : "ALREADY_SENT"
            results.push({ candidateId: candidate.id, name: candidate.name, status: "SKIPPED", reason, message: SKIP_MESSAGES[reason] })
            continue
        }

        const variables = {
            candidate_name: candidate.name || "there",
            drive_title: drive.title,
            company_name: org?.name || "the hiring team",
            interview_link: interviewLink,
            expiry_date: expiryDate,
            round_number: String(round.roundNumber),
            round_title: round.title || round.name || `Round ${round.roundNumber}`,
            interview_date: candidate.interviewSlot ? formatEmailDateTime(candidate.interviewSlot) : "to be scheduled",
        }
        let status = "QUEUED", communicationId, error
        try {
            const sent = await communicationServiceClient.send({
                entityType: "CLIENT", entityId: tenantId, channel: template.type,
                eventType: `ROUND_${purpose}`, recipient,
                subject: template.type === "EMAIL" ? renderTemplateText(template.subject, variables) : undefined,
                body: renderTemplateText(template.body, variables),
                // The sender shows as the organization, and the email carries its logo and name.
                ...(template.type === "EMAIL" ? { variables: { company_name: variables.company_name, from_name: senderNameOf(org) }, html: brandedTextEmail(org, renderTemplateText(template.subject, variables), renderTemplateText(template.body, variables)) } : {}),
                metadata: { driveId: String(drive._id), candidateId: candidate.id, roundNumber: Number(roundNumber), purpose },
            }, ctx)
            communicationId = sent?.id
            status = mapServiceStatus(sent?.status)          // usually QUEUED: it is not "sent" until the provider says so
        } catch (err) {
            status = "FAILED"
            error = String(err.message || "SEND_FAILED").slice(0, 200)
            console.error(`[client-service] round communication failed for candidate ${candidate.id}:`, err.message)
        }

        const set = {
            [`${path}.$[m].status`]: status, [`${path}.$[m].updatedAt`]: new Date(),
            ...(communicationId ? { [`${path}.$[m].communicationId`]: String(communicationId) } : {}),
            ...(error ? { [`${path}.$[m].error`]: error } : {}),
        }
        await InterviewDrive.updateOne({ _id: drive._id, tenantId }, { $set: set }, { arrayFilters: [roundFilter, candidateFilter, { "m._id": entryId }] })

        results.push({ candidateId: candidate.id, name: candidate.name, status, communicationId, ...(error ? { message: "Could not queue the message." } : {}) })
    }

    const count = (s) => results.filter((r) => r.status === s).length
    return {
        results,
        queuedCount: count("QUEUED") + count("SENT") + count("DELIVERED"),
        sentCount: count("QUEUED") + count("SENT") + count("DELIVERED"),   // kept for existing callers: requests accepted
        failedCount: count("FAILED"),
        skippedCount: count("SKIPPED"),
    }
}

// Reconcile QUEUED / SENT messages with what the communication service now knows (provider accepted, delivered,
// failed). Status only moves forward (see advanceStatus). Safe to call repeatedly, e.g. when the page opens.
export const refreshRoundCommunications = async (tenantId, driveId, roundNumber, ctx) => {
    requireValidObjectId(driveId, "DRIVE_NOT_FOUND", "Interview drive not found.")
    const drive = await InterviewDrive.findOne({ _id: driveId, tenantId })
    if (!drive) throw new ApiError(404, "DRIVE_NOT_FOUND", "Interview drive not found.")
    const round = drive.rounds.find((r) => r.roundNumber === Number(roundNumber))
    if (!round) throw new ApiError(404, "ROUND_NOT_FOUND", "Round not found on this drive.")

    const pending = round.candidates.flatMap((c) => (c.communications || [])
        .filter((m) => ["QUEUED", "SENT"].includes(m.status) && m.communicationId)
        .map((m) => ({ candidate: c, message: m })))
    if (pending.length === 0) return { updated: 0 }

    const known = new Map()      // "eventType:candidateId" -> latest status from the communication service
    for (const eventType of [...new Set(pending.map((p) => `ROUND_${p.message.purpose}`))]) {
        const rows = await communicationServiceClient.getInviteStatusForDrive(String(drive._id), eventType, ctx).catch(() => [])
        for (const row of rows || []) known.set(`${eventType}:${row.candidateId}`, row.status)
    }

    let updated = 0
    for (const { candidate, message } of pending) {
        const reported = known.get(`ROUND_${message.purpose}:${candidate.id}`)
        if (!reported) continue
        const next = advanceStatus(message.status, mapServiceStatus(reported))
        if (next === message.status) continue
        await InterviewDrive.updateOne({ _id: drive._id, tenantId }, { $set: { "rounds.$[r].candidates.$[c].communications.$[m].status": next, "rounds.$[r].candidates.$[c].communications.$[m].updatedAt": new Date() } },
            { arrayFilters: [{ "r.roundNumber": Number(roundNumber) }, { "c.id": candidate.id }, { "m._id": message._id }] })
        updated += 1
    }
    return { updated }
}
