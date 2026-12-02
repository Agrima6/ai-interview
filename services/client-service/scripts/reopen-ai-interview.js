/**
 * Let candidates whose AI interview ended by itself start it again. Dry run by default.
 *
 * An interview that ends is marked COMPLETED, and a COMPLETED interview can never be started again, so a candidate whose session
 * broke at the start is locked out. This puts them back to "invited" with a clean record: no earlier interview, report, flags or
 * slot. What was there is saved to a backup file first, and the earlier conversation stays in the interviewer service.
 *
 *   node scripts/reopen-ai-interview.js --org nifco --emails "a@x.com, b@y.com"            # show what would change
 *   node scripts/reopen-ai-interview.js --org nifco --emails "a@x.com, b@y.com" --apply    # do it
 */
import "dotenv/config"
import fs from "node:fs"
import mongoose from "mongoose"
import { InterviewDrive } from "../models/interviewDrive.model.js"
import { OaAccount } from "../models/oa.model.js"

const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i >= 0 ? process.argv[i + 1] : undefined }
const term = arg("org"); const apply = process.argv.includes("--apply")
const emails = String(arg("emails") || "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean)
if (!term || !emails.length) { console.log('Usage: node scripts/reopen-ai-interview.js --org <part of the organization name> --emails "a@x.com, b@y.com" [--apply]'); process.exit(1) }
const when = (d) => (d ? new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(new Date(d)) : "-")

await mongoose.connect(process.env.MONGODB_URL)
const accounts = await OaAccount.find({ orgName: new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") }).select("tenantId").lean()
const drives = await InterviewDrive.find({ tenantId: { $in: accounts.map((a) => String(a.tenantId)) }, "rounds.candidates.email": { $in: emails } }).lean()
const backup = []; let changed = 0; const seen = new Set()
for (const drive of drives) for (const round of drive.rounds || []) {
    if (drive.status !== "ACTIVE" || round.status !== "ACTIVE") console.log(`(note: ${drive.title} round ${round.roundNumber} is ${drive.status}/${round.status}: candidates cannot start it until it is active)`)
    for (const c of round.candidates || []) {
        const email = String(c.email || "").toLowerCase(); if (!emails.includes(email)) continue
        seen.add(email)
        if (!["COMPLETED", "SCHEDULED", "INVITED"].includes(c.status)) { console.log(`- ${c.name} <${c.email}> is ${c.status}: left alone`); continue }
        console.log(`- ${c.name} <${c.email}> | ${drive.title} round ${round.roundNumber} | was ${c.status}, attempted ${when(c.attemptedDate)}, ${c.malpracticeFlags || 0} flags, interview ${c.agentInterviewId || "none"}  ->  INVITED, clean record`)
        backup.push({ driveId: String(drive._id), roundNumber: round.roundNumber, candidateId: c.id, email: c.email, status: c.status, agentInterviewId: c.agentInterviewId || null, agentReport: c.agentReport || null, attemptedDate: c.attemptedDate || null, malpracticeFlags: c.malpracticeFlags || 0, violations: c.violations || [], interviewSlot: c.interviewSlot || null })
        if (!apply) continue
        const r = await InterviewDrive.updateOne({ _id: drive._id }, { $set: { "rounds.$[r].candidates.$[c].status": "INVITED", "rounds.$[r].candidates.$[c].agentInterviewId": null, "rounds.$[r].candidates.$[c].agentReport": null, "rounds.$[r].candidates.$[c].attemptedDate": null, "rounds.$[r].candidates.$[c].malpracticeFlags": 0, "rounds.$[r].candidates.$[c].violations": [], "rounds.$[r].candidates.$[c].interviewSlot": null } }, { arrayFilters: [{ "r.roundNumber": round.roundNumber }, { "c.id": c.id }], timestamps: false })
        changed += r.modifiedCount
    }
}
if (apply && backup.length) { const file = `/tmp/ai-reopen-backup-${Date.now()}.json`; fs.writeFileSync(file, JSON.stringify(backup)); console.log(`\nWhat was there before is saved in ${file}`) }
const missing = emails.filter((e) => !seen.has(e))
if (missing.length) console.log(`\nNot found in any AI interview drive: ${missing.join(", ")}`)
console.log(apply ? `\nDone: ${changed} candidate(s) reopened.` : "\nDry run - nothing changed. Run again with --apply.")
await mongoose.disconnect()
