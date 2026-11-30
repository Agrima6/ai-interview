/**
 * Let chosen students take an online test again, and email them. Dry run by default.
 *
 * Their earlier sitting is KEPT (answers, score, proctoring events) but set aside, so it no longer counts and the student starts a
 * clean attempt with the same access code. Only a FINISHED sitting is set aside; someone in the middle of a test is left alone.
 * The test must still be open (scripts/extend-deadline.js). An AI interview they already finished is not repeated.
 *
 *   node scripts/allow-retake.js --org nifco --emails "a@x.com, b@y.com"                 # list what would happen
 *   node scripts/allow-retake.js --org nifco --emails "a@x.com, b@y.com" --apply         # set aside + email
 *   node scripts/allow-retake.js --org nifco --emails "..." --apply --no-email           # set aside only
 */
import "dotenv/config"
import mongoose from "mongoose"
import { OaAccount, OaAssessment, OaStudent, OaAttempt } from "../models/oa.model.js"
import { sendInvites } from "../services/oaAssessment.service.js"

const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i >= 0 ? process.argv[i + 1] : undefined }
const term = arg("org"); const apply = process.argv.includes("--apply"); const email = !process.argv.includes("--no-email")
const emails = String(arg("emails") || "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean)
if (!term || !emails.length) { console.log('Usage: node scripts/allow-retake.js --org <part of the organization name> --emails "a@x.com, b@y.com" [--apply] [--no-email]'); process.exit(1) }
const rx = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i")
const FINISHED = ["SUBMITTED", "AUTO_SUBMITTED", "TERMINATED"]
const when = (d) => (d ? new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(new Date(d)) : "-")

await mongoose.connect(process.env.MONGODB_URL)
const accounts = await OaAccount.find({ orgName: rx }).select("_id").lean()
const seen = new Set(); let moved = 0
for (const account of accounts) {
    const assessments = await OaAssessment.find({ accountId: account._id, status: "PUBLISHED", kind: "TEST" }).select("title roundNumber schedule").lean()
    for (const a of assessments) {
        const students = await OaStudent.find({ assessmentId: a._id, emailNormalized: { $in: emails } }).select("name email").lean()
        if (!students.length) continue
        const closed = a.schedule?.endAt && new Date(a.schedule.endAt) <= new Date()
        console.log(`${a.title} (round ${a.roundNumber || 1}) | open until ${when(a.schedule?.endAt)}${closed ? "  - CLOSED: extend it first" : ""}`)
        const toEmail = []
        for (const s of students) {
            seen.add(s.email.toLowerCase())
            const attempt = await OaAttempt.findOne({ assessmentId: a._id, studentId: s._id }).select("status percent submittedAt violationCount").lean()
            if (!attempt) { console.log(`- ${s.name} <${s.email}> | no attempt yet - just needs the email`); toEmail.push(s._id); continue }
            if (!FINISHED.includes(attempt.status)) { console.log(`- ${s.name} <${s.email}> | attempt is ${attempt.status} (still in progress) - left alone`); continue }
            console.log(`- ${s.name} <${s.email}> | earlier sitting: ${attempt.status}, ${attempt.percent ?? "-"}%, ${attempt.violationCount || 0} violations, ${when(attempt.submittedAt)} -> will be set aside`)
            toEmail.push(s._id)
            if (apply && !closed) {
                await OaAttempt.updateOne({ _id: attempt._id, studentId: s._id }, { $set: { originalStudentId: s._id, studentId: new mongoose.Types.ObjectId(), supersededAt: new Date() } })
                moved += 1
            }
        }
        if (apply && !closed && email && toEmail.length) {
            const r = await sendInvites(account._id, String(a._id), { studentIds: toEmail.map(String), resend: true })
            console.log(`  emails sent ${r.sent} of ${r.attempted}${r.failed.length ? `; failed: ${r.failed.map((f) => `${f.email} (${f.reason})`).join(", ")} - run scripts/resend-test-invites.js for these` : ""}`)
        }
    }
}
const missing = emails.filter((e) => !seen.has(e))
if (missing.length) console.log(`\nNot found in any live test: ${missing.join(", ")}`)
console.log(apply ? `\nDone: ${moved} earlier sitting(s) set aside.` : "\nDry run - nothing changed. Run again with --apply.")
await mongoose.disconnect()
