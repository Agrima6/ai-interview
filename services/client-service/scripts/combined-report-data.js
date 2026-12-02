/**
 * Collects everything the combined report (online test + video + AI interview, with analysis and answers) needs for one hiring
 * drive: each candidate's test result and answers, and their AI interview report. Reads only; AI reports that finished since the
 * interview are picked up first, as on the results page.
 *
 *   node scripts/combined-report-data.js --org nifco --title "Nifco Campus Hiring" --out /tmp/nifco-combined.json
 *
 * Then build the page anywhere with: node scripts/render-combined-report.js data.json report.html [logo-file]
 */
import "dotenv/config"
import fs from "node:fs"
import mongoose from "mongoose"
import { InterviewDrive } from "../models/interviewDrive.model.js"
import { OaAccount, OaAssessment } from "../models/oa.model.js"
import { attemptDetail, resultRowsOf } from "../services/oaAssessment.service.js"
import { refreshDriveReports } from "../services/interviewDrive.service.js"
import { brandForAccount, findClientByTenant } from "../services/oaBrand.service.js"

const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i >= 0 ? process.argv[i + 1] : undefined }
const term = arg("org"); const titleTerm = arg("title"); const out = arg("out") || "/tmp/combined-report.json"
if (!term || !titleTerm) { console.log('Usage: node scripts/combined-report-data.js --org <part of the organization name> --title <part of the test name> [--out file.json]'); process.exit(1) }
const rx = (t) => new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i")
const FINISHED = ["SUBMITTED", "AUTO_SUBMITTED", "TERMINATED"]
const clip = (v, n) => { const s = typeof v === "string" ? v : v === null || v === undefined ? "" : JSON.stringify(v); return s.length > n ? `${s.slice(0, n)}...` : s }

await mongoose.connect(process.env.MONGODB_URL)
const accounts = await OaAccount.find({ orgName: rx(term) }).lean()
const tests = await OaAssessment.find({ accountId: { $in: accounts.map((a) => a._id) }, title: rx(titleTerm), kind: "TEST", status: "PUBLISHED", followUpOf: null }).lean()
if (!tests.length) { console.log("No published test matches."); await mongoose.disconnect(); process.exit(0) }
console.log(`Tests included: ${tests.map((t) => t.title).join(" | ")} (${tests.length})`)

const questions = {}; const sections = {}; const candidates = new Map()
for (const t of tests) {
    const passPercent = t.settings?.passPercent ?? 40
    for (const [i, s] of (t.sections || []).entries()) sections[s.id] = s.title || `Section ${i + 1}`
    for (const q of t.questions || []) questions[q.id] = { id: q.id, sectionId: q.sectionId, type: q.type, text: clip(q.text, 400), marks: q.marks, modelAnswer: clip(q.modelAnswer, 300) }
    for (const r of await resultRowsOf(t)) {
        const key = String(r.email || "").toLowerCase()
        const row = { name: r.name, email: r.email, phone: r.phone, rollNumber: r.rollNumber, status: r.status, score: r.score, maxScore: r.maxScore, passPercent, adminDecision: r.adminDecision, followUp: r.followUp, aiStatus: r.aiResult?.status || null, aiScore: r.aiResult?.score ?? null, answers: {} }
        if (r.attemptId && FINISHED.includes(r.status)) {
            try {
                const d = await attemptDetail(t.accountId, String(t._id), r.attemptId)
                for (const sec of d.sections) for (const q of sec.questions) {
                    const a = q.answer
                    const shown = q.options?.length ? (a?.selectedText || []).join("; ") : q.type === "VIDEO" ? (a?.video ? "Video recorded" : "") : typeof a === "string" ? clip(a, 700) : a && typeof a === "object" ? clip(a.code || a.text || a, 700) : ""
                    row.answers[q.id] = { a: shown, ok: q.options?.length ? (q.correctText || []).join("; ") : "", m: q.grade?.marks ?? null }
                }
            } catch (error) { console.log(`(no answers for ${r.email}: ${error.message})`) }
        }
        const had = candidates.get(key)
        if (!had || (FINISHED.includes(row.status) && !FINISHED.includes(had.status))) candidates.set(key, row)
    }
}

const parts = [...new Map(tests.filter((t) => t.aiPart?.enabled && t.aiPart.aiInterviewDriveId).map((t) => [`${t.aiPart.aiInterviewDriveId}|${t.aiPart.roundNumber || 1}`, t.aiPart])).values()]
const ai = {}
for (const part of parts) {
    try { await Promise.race([refreshDriveReports(part.aiInterviewDriveId, { all: true }), new Promise((r) => setTimeout(r, 30000))]) } catch (error) { console.log(`(could not refresh reports: ${error.message})`) }
    const drive = await InterviewDrive.findById(part.aiInterviewDriveId).select("rounds").lean()
    const round = (drive?.rounds || []).find((r) => r.roundNumber === (part.roundNumber || 1)) || drive?.rounds?.[0]
    for (const c of round?.candidates || []) ai[String(c.email || "").toLowerCase()] = { status: c.status, aiScore: c.aiScore ?? null, exp: c.exp || "", attemptedDate: c.attemptedDate || null, agentReport: c.agentReport ? { evaluation_status: c.agentReport.evaluation_status, final_score: c.agentReport.final_score, competency_scores: c.agentReport.competency_scores, content: { answered_questions: c.agentReport.content?.answered_questions, asked_questions: c.agentReport.content?.asked_questions, overall: c.agentReport.content?.overall, questions: c.agentReport.content?.questions } } : null }
}
for (const [email, row] of candidates) { const a = ai[email]; if (a) { row.aiStatus = a.status; row.aiScore = a.aiScore; row.ai = a } }

const account = accounts.find((x) => String(x._id) === String(tests[0].accountId))
const brand = await brandForAccount(account); const client = await findClientByTenant(account.tenantId)
const videoMax = tests[0].questions.filter((q) => q.type === "VIDEO").reduce((s, q) => s + q.marks, 0) || 10
fs.writeFileSync(out, JSON.stringify({ rows: [...candidates.values()], questions, sections, videoMax, brand: { name: brand.name, color: client?.branding?.primaryColor || brand.color, fontFamily: client?.branding?.fontFamily || "", logoPath: brand.logoPath }, title: tests[0].title, generatedAt: new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "long" }).format(new Date()) }))
console.log(`Candidates ${candidates.size} | with answers ${[...candidates.values()].filter((r) => Object.keys(r.answers).length).length} | with an AI report ${[...candidates.values()].filter((r) => r.ai?.agentReport).length}`)
console.log(`Written to ${out}`)
await mongoose.disconnect()
