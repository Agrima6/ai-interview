/**
 * Collects what the AI interview report needs for one hiring drive: each candidate's score, the AI's written report and the
 * conversation transcript. Reads only; the AI reports that finished since the interview are picked up first, as on the results page.
 *
 *   node scripts/ai-report-data.js --org nifco --title "Nifco Campus Hiring" --out /tmp/nifco-ai.json
 *
 * Then copy the file anywhere and build the page with: node scripts/render-ai-report.js data.json report.html [logo-file]
 */
import "dotenv/config"
import fs from "node:fs"
import mongoose from "mongoose"
import { InterviewDrive } from "../models/interviewDrive.model.js"
import { OaAccount, OaAssessment } from "../models/oa.model.js"
import { agentServiceClient } from "../config/agentServiceClient.js"
import { refreshDriveReports } from "../services/interviewDrive.service.js"
import { brandForAccount, findClientByTenant } from "../services/oaBrand.service.js"

const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i >= 0 ? process.argv[i + 1] : undefined }
const term = arg("org"); const titleTerm = arg("title"); const out = arg("out") || "/tmp/ai-report.json"
if (!term || !titleTerm) { console.log('Usage: node scripts/ai-report-data.js --org <part of the organization name> --title <part of the test name> [--out file.json]'); process.exit(1) }
const rx = (t) => new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i")

await mongoose.connect(process.env.MONGODB_URL)
const accounts = await OaAccount.find({ orgName: rx(term) }).lean()
const tests = await OaAssessment.find({ accountId: { $in: accounts.map((a) => a._id) }, title: rx(titleTerm), kind: "TEST", status: "PUBLISHED", followUpOf: null }).lean()
const parts = [...new Map(tests.filter((t) => t.aiPart?.enabled && t.aiPart.aiInterviewDriveId).map((t) => [`${t.aiPart.aiInterviewDriveId}|${t.aiPart.roundNumber || 1}`, t.aiPart])).values()]
if (!parts.length) { console.log("No matching test has an AI interview attached."); await mongoose.disconnect(); process.exit(0) }

const candidates = []; let driveTitle = ""
for (const part of parts) {
    try { await Promise.race([refreshDriveReports(part.aiInterviewDriveId, { all: true }), new Promise((r) => setTimeout(r, 30000))]) } catch (error) { console.log(`(could not refresh reports: ${error.message})`) }
    const drive = await InterviewDrive.findById(part.aiInterviewDriveId).select("title rounds").lean()
    driveTitle = drive?.title || driveTitle
    const round = (drive?.rounds || []).find((r) => r.roundNumber === (part.roundNumber || 1)) || drive?.rounds?.[0]
    for (const c of round?.candidates || []) candidates.push({ name: c.name, email: c.email, phone: c.phone || "", rollNumber: c.rollNumber || "", exp: c.exp || "", status: c.status, aiScore: c.aiScore ?? null, agentReport: c.agentReport || null, attemptedDate: c.attemptedDate || null, malpracticeFlags: c.malpracticeFlags || 0, agentInterviewId: c.agentInterviewId || null })
}
console.log(`AI interview: ${driveTitle} | ${candidates.length} candidates`)
const queue = candidates.filter((c) => c.agentInterviewId && c.agentReport)
const worker = async () => {
    while (queue.length) {
        const c = queue.shift()
        try { c.transcript = ((await agentServiceClient.getTranscript(c.agentInterviewId)) || []).map((r) => ({ speaker: r.speaker, text: r.text, at: r.at || null })) } catch (error) { c.transcript = []; console.log(`(no transcript for ${c.email}: ${error.message})`) }
    }
}
await Promise.all(Array.from({ length: 4 }, worker))
for (const c of candidates) delete c.agentInterviewId

const account = accounts.find((a) => String(a._id) === String(tests[0].accountId))
const brand = await brandForAccount(account); const client = await findClientByTenant(account.tenantId)
fs.writeFileSync(out, JSON.stringify({ candidates, brand: { name: brand.name, color: client?.branding?.primaryColor || brand.color, fontFamily: client?.branding?.fontFamily || "", logoPath: brand.logoPath }, title: tests[0].title, generatedAt: new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "long" }).format(new Date()) }))
console.log(`With a report: ${candidates.filter((c) => c.agentReport).length} | with a transcript: ${candidates.filter((c) => c.transcript?.length).length}`)
console.log(`Written to ${out}`)
await mongoose.disconnect()
