/**
 * Email the AI interview invitation to chosen candidates again (the same email HR's "invite again" sends). Dry run by default.
 * Someone whose interview is already COMPLETED is skipped, and so is anyone invited a moment ago.
 *
 *   node scripts/send-ai-invites.js --org nifco --emails "a@x.com, b@y.com"            # show who would get it
 *   node scripts/send-ai-invites.js --org nifco --emails "a@x.com, b@y.com" --apply    # send
 */
import "dotenv/config"
import mongoose from "mongoose"
import { InterviewDrive } from "../models/interviewDrive.model.js"
import { OaAccount } from "../models/oa.model.js"
import { resendInvites } from "../services/interviewDrive.service.js"

const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i >= 0 ? process.argv[i + 1] : undefined }
const term = arg("org"); const apply = process.argv.includes("--apply")
const emails = String(arg("emails") || "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean)
if (!term || !emails.length) { console.log('Usage: node scripts/send-ai-invites.js --org <part of the organization name> --emails "a@x.com, b@y.com" [--apply]'); process.exit(1) }

await mongoose.connect(process.env.MONGODB_URL)
const accounts = await OaAccount.find({ orgName: new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") }).select("tenantId").lean()
const drives = await InterviewDrive.find({ tenantId: { $in: accounts.map((a) => String(a.tenantId)) }, "rounds.candidates.email": { $in: emails } }).select("title tenantId rounds").lean()
const seen = new Set(); let sent = 0
for (const drive of drives) for (const round of drive.rounds || []) {
    const mine = (round.candidates || []).filter((c) => emails.includes(String(c.email || "").toLowerCase()))
    if (!mine.length) continue
    for (const c of mine) { seen.add(String(c.email).toLowerCase()); console.log(`- ${c.name} <${c.email}> | ${drive.title} round ${round.roundNumber} | status ${c.status}`) }
    if (!apply) continue
    try {
        const r = await resendInvites(drive.tenantId, String(drive._id), round.roundNumber, mine.map((c) => c.id), { requestId: `script-ai-invite-${Date.now()}` })
        sent += r.sent
        console.log(`  sent ${r.sent}${r.skipped?.length ? `; skipped: ${r.skipped.map((s) => `${s.email} (${s.reason})`).join(", ")}` : ""}`)
    } catch (error) { console.log(`  not sent: ${error.message}`) }
}
const missing = emails.filter((e) => !seen.has(e))
if (missing.length) console.log(`\nNot found in any AI interview drive: ${missing.join(", ")}`)
console.log(apply ? `\nDone: ${sent} invitation(s) sent.` : "\nDry run - nothing sent. Run again with --apply.")
await mongoose.disconnect()
