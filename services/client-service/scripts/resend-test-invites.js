/**
 * Send the test invitation (with the candidate's access code) again to chosen people. Dry run by default.
 * The test must still be open - extend it first with scripts/extend-deadline.js if it has closed.
 *
 *   node scripts/resend-test-invites.js --org nifco --emails "a@x.com, b@y.com"            # list who would be emailed
 *   node scripts/resend-test-invites.js --org nifco --emails "a@x.com, b@y.com" --apply    # send
 */
import "dotenv/config"
import mongoose from "mongoose"
import { OaAccount, OaAssessment, OaStudent } from "../models/oa.model.js"
import { sendInvites } from "../services/oaAssessment.service.js"

const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i >= 0 ? process.argv[i + 1] : undefined }
const term = arg("org"); const apply = process.argv.includes("--apply")
const emails = String(arg("emails") || "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean)
if (!term || !emails.length) { console.log('Usage: node scripts/resend-test-invites.js --org <part of the organization name> --emails "a@x.com, b@y.com" [--apply]'); process.exit(1) }
const rx = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i")

await mongoose.connect(process.env.MONGODB_URL)
const accounts = await OaAccount.find({ orgName: rx }).select("_id orgName").lean()
let total = 0
for (const account of accounts) {
    const assessments = await OaAssessment.find({ accountId: account._id, status: "PUBLISHED", kind: "TEST" }).select("title roundNumber schedule").lean()
    for (const a of assessments) {
        const students = await OaStudent.find({ assessmentId: a._id, emailNormalized: { $in: emails } }).select("name email invite").lean()
        if (!students.length) continue
        const ended = a.schedule?.endAt && new Date(a.schedule.endAt) <= new Date()
        console.log(`${a.title} (round ${a.roundNumber || 1})${ended ? "  - CLOSED: extend it first, nothing can be sent" : ""}`)
        for (const s of students) console.log(`- ${s.name} <${s.email}> | last invite ${s.invite?.status || "-"}`)
        total += students.length
        if (apply && !ended) {
            const r = await sendInvites(account._id, String(a._id), { studentIds: students.map((s) => String(s._id)), resend: true })
            console.log(`  sent ${r.sent} of ${r.attempted}${r.failed.length ? `; failed: ${r.failed.map((f) => `${f.email} (${f.reason})`).join(", ")}` : ""}`)
        }
    }
}
console.log(total ? (apply ? "\nDone." : `\n${total} would be emailed. Run again with --apply.`) : "\nNobody matched those emails.")
await mongoose.disconnect()
