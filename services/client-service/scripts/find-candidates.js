/**
 * Look people up by name in one organization and show where each stands: the invitation email, the online test attempt and
 * the AI interview. READ-ONLY - it changes nothing and prints no access codes.
 *
 *   node scripts/find-candidates.js --org nifco --names "dhruv mishra, ashutosh pande, ravi"
 */
import "dotenv/config"
import mongoose from "mongoose"
import Client from "../models/client.model.js"
import { InterviewDrive } from "../models/interviewDrive.model.js"
import { OaAccount, OaAssessment, OaStudent, OaAttempt } from "../models/oa.model.js"

const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i >= 0 ? process.argv[i + 1] : undefined }
const term = arg("org"); const names = String(arg("names") || "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean)
if (!term || !names.length) { console.log('Usage: node scripts/find-candidates.js --org <part of the organization name> --names "first last, first last"'); process.exit(1) }
const rx = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i")
const when = (d) => (d ? new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(new Date(d)) : "-")
// every word of the typed name must appear somewhere in the stored name
const matches = (stored, typed) => typed.split(/\s+/).every((w) => String(stored || "").toLowerCase().includes(w))

await mongoose.connect(process.env.MONGODB_URL)
const accounts = await OaAccount.find({ orgName: rx }).select("_id tenantId").lean()
const clients = await Client.find({ name: rx }).select("tenantId").lean()
const tenantIds = [...new Set([...clients.map((c) => String(c.tenantId || c._id)), ...accounts.map((a) => a.tenantId).filter(Boolean).map(String)])]
const assessments = await OaAssessment.find({ accountId: { $in: accounts.map((a) => a._id) }, status: { $ne: "ARCHIVED" } }).select("title roundNumber kind").lean()
const students = await OaStudent.find({ assessmentId: { $in: assessments.map((a) => a._id) } }).select("name email assessmentId invite approval").lean()
const attempts = await OaAttempt.find({ assessmentId: { $in: assessments.map((a) => a._id) } }).select("studentId status startedAt submittedAt endReason percent violationCount").lean()
const drives = await InterviewDrive.find({ tenantId: { $in: tenantIds }, deletedAt: null }).select("title rounds.roundNumber rounds.candidates.name rounds.candidates.email rounds.candidates.status rounds.candidates.invitedAt rounds.candidates.lastInviteAt rounds.candidates.attemptedDate rounds.candidates.agentInterviewId rounds.candidates.aiScore").lean()

for (const typed of names) {
    console.log(`\n=== "${typed}" ===`)
    let hit = 0
    for (const s of students.filter((x) => matches(x.name, typed))) {
        hit += 1
        const a = assessments.find((x) => String(x._id) === String(s.assessmentId))
        console.log(`- TEST  ${s.name} <${s.email}> | ${a?.title} r${a?.roundNumber || 1} | approval ${s.approval?.status || "-"} | email ${s.invite?.status || "-"} (last ${when(s.invite?.sentAt)}${s.invite?.error ? `, error: ${s.invite.error}` : ""})`)
        const ats = attempts.filter((x) => String(x.studentId) === String(s._id))
        if (!ats.length) console.log("    test attempt: none (has not started)")
        for (const t of ats) console.log(`    test attempt: ${t.status} | started ${when(t.startedAt)} | submitted ${when(t.submittedAt)} | score ${t.percent ?? "-"}% | ${t.endReason ? `reason: ${t.endReason} | ` : ""}violations ${t.violationCount || 0}`)
    }
    for (const d of drives) for (const r of d.rounds || []) for (const c of r.candidates || []) {
        if (!matches(c.name, typed)) continue
        hit += 1
        console.log(`- AI    ${c.name} <${c.email}> | ${d.title} r${r.roundNumber} | status ${c.status} | invited ${when(c.invitedAt || c.lastInviteAt)} | interview ${c.attemptedDate ? `ended ${when(c.attemptedDate)}` : c.agentInterviewId ? "started, not finished" : "not started"} | AI score ${c.aiScore ?? "-"}`)
    }
    if (!hit) console.log("  no match - check the spelling, or search with just one word of the name")
}
console.log("")
await mongoose.disconnect()
