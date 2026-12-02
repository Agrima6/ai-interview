/**
 * Why did a candidate's AI interview end? READ-ONLY. For each email it prints the candidate's record in the AI interview drives of
 * an organization (status, dates, slot, proctoring flags and what they were) and what the interviewer service holds for it
 * (its status, the integrity-flag count, and the first lines of the conversation).
 *
 *   node scripts/inspect-ai-candidates.js --org nifco --emails "a@x.com, b@y.com"
 */
import "dotenv/config"
import mongoose from "mongoose"
import { InterviewDrive } from "../models/interviewDrive.model.js"
import { OaAccount } from "../models/oa.model.js"
import { agentServiceClient } from "../config/agentServiceClient.js"

const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i >= 0 ? process.argv[i + 1] : undefined }
const term = arg("org"); const emails = String(arg("emails") || "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean)
if (!term || !emails.length) { console.log('Usage: node scripts/inspect-ai-candidates.js --org <part of the organization name> --emails "a@x.com, b@y.com"'); process.exit(1) }
const when = (d) => (d ? new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "medium" }).format(new Date(d)) : "-")

await mongoose.connect(process.env.MONGODB_URL)
const accounts = await OaAccount.find({ orgName: new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") }).select("tenantId orgName").lean()
const drives = await InterviewDrive.find({ tenantId: { $in: accounts.map((a) => String(a.tenantId)) }, "rounds.candidates.email": { $in: emails } }).select("title expiryDate status rounds").lean()
const found = new Set()
for (const drive of drives) for (const round of drive.rounds || []) for (const c of round.candidates || []) {
    const email = String(c.email || "").toLowerCase(); if (!emails.includes(email)) continue
    found.add(email)
    console.log(`\n== ${c.name} <${c.email}>`)
    console.log(`   drive: ${drive.title} (round ${round.roundNumber}, drive ${drive.status}, round ${round.status}, closes ${when(round.expiryDate || drive.expiryDate)})`)
    console.log(`   record: status ${c.status} | attempted ${when(c.attemptedDate)} | slot ${when(c.interviewSlot)} | proctoring flags ${c.malpracticeFlags || 0}`)
    for (const v of c.violations || []) console.log(`   flag: ${v.reason || v.type || JSON.stringify(v).slice(0, 80)} at ${when(v.occurredAt)}`)
    console.log(`   agent interview id: ${c.agentInterviewId || "none"} | report: ${c.agentReport ? `${c.agentReport.status || "?"} / ${c.agentReport.evaluation_status || "?"}` : "none"}`)
    if (c.agentInterviewId) {
        try {
            const i = await agentServiceClient.getInterview(c.agentInterviewId)
            console.log(`   agent says: status ${i?.status} | language ${i?.language} | integrity flags ${i?.integrity_flag_count ?? "?"} | created ${when(i?.created_at)}`)
        } catch (error) { console.log(`   agent says: (could not read: ${error.message})`) }
        try {
            const t = (await agentServiceClient.getTranscript(c.agentInterviewId)) || []
            console.log(`   conversation: ${t.length} lines (${t.filter((l) => l.speaker === "candidate").length} from the candidate), first at ${when(t[0]?.at)}, last at ${when(t[t.length - 1]?.at)}`)
            for (const l of t.slice(0, 4)) console.log(`     ${l.speaker}: ${String(l.text).slice(0, 110).replace(/\n/g, " ")}`)
        } catch (error) { console.log(`   conversation: (could not read: ${error.message})`) }
    }
}
const missing = emails.filter((e) => !found.has(e))
if (missing.length) console.log(`\nNot found in any AI interview drive: ${missing.join(", ")}`)
await mongoose.disconnect()
