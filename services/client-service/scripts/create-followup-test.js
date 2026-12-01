/**
 * A make-up test for people who sat a test but still owe its video question and AI interview. Dry run by default.
 *
 * It makes a NEW test that holds only the original test's video question(s), opens it for a window (flexible: take it any time
 * inside), emails everyone who sat the original on the chosen day, and hooks the AI interview to it. The marks are not shown apart:
 * the original test's results gain a "Video question" column and the score, % and rank include the video marks.
 * Billing is not touched: these candidates were already invited once.
 *
 *   node scripts/create-followup-test.js --org nit --date 2026-12-01 --from "2026-12-01 18:00" --until "2026-12-02 18:00"
 *   ... add --test "part of the test's title" if the organization sat more than one test that day
 *   ... add --apply to create, publish and email;  --no-email to create without emailing;  --minutes 30 to change the time allowed
 *   ... add --extend-ai to move the AI interview's closing date to --until when it closes sooner
 */
import "dotenv/config"
import mongoose from "mongoose"
import { InterviewDrive } from "../models/interviewDrive.model.js"
import { OaAccount, OaAssessment, OaAttempt, OaStudent } from "../models/oa.model.js"
import { addStudents, publish, sendInvites } from "../services/oaAssessment.service.js"

const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i >= 0 ? process.argv[i + 1] : undefined }
const flag = (name) => process.argv.includes(`--${name}`)
const term = arg("org"); const apply = flag("apply")
const ist = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" })
const day = arg("date") || ist.format(new Date())
const toInstant = (text) => { const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{1,2}):(\d{2})$/.exec(String(text || "").trim()); return m ? new Date(`${m[1]}T${m[2].padStart(2, "0")}:${m[3]}:00.000+05:30`) : null }
const startAt = toInstant(arg("from")); const endAt = toInstant(arg("until"))
if (!term || !startAt || !endAt || endAt <= startAt || !/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    console.log('Usage: node scripts/create-followup-test.js --org <part of the organization name> [--date YYYY-MM-DD] --from "YYYY-MM-DD HH:MM" --until "YYYY-MM-DD HH:MM" [--id <test id> | --test <part of title>] [--minutes N] [--apply] [--no-email] [--extend-ai]  (Indian time)')
    process.exit(1)
}
const when = (d) => (d ? new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(new Date(d)) : "-")
const rx = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i")
const from = new Date(`${day}T00:00:00.000+05:30`); const to = new Date(`${day}T23:59:59.999+05:30`)
const FINISHED = ["SUBMITTED", "AUTO_SUBMITTED", "TERMINATED"]

await mongoose.connect(process.env.MONGODB_URL)
const accounts = await OaAccount.find({ orgName: rx }).select("_id orgName").lean()
if (!accounts.length) { console.log(`No online-test account matches "${term}".`); await mongoose.disconnect(); process.exit(0) }

// The tests of this organization that candidates finished on that day.
const attempts = await OaAttempt.find({ accountId: { $in: accounts.map((a) => a._id) }, status: { $in: FINISHED }, supersededAt: null, $or: [{ submittedAt: { $gte: from, $lte: to } }, { submittedAt: null, startedAt: { $gte: from, $lte: to } }] }).select("assessmentId studentId status grades").lean()
const byTest = new Map()
for (const a of attempts) byTest.set(String(a.assessmentId), [...(byTest.get(String(a.assessmentId)) || []), a])
let tests = await OaAssessment.find({ _id: { $in: [...byTest.keys()] }, followUpOf: null, kind: "TEST" }).lean()
if (arg("id")) tests = tests.filter((x) => String(x._id) === arg("id"))
if (arg("test")) { const t = new RegExp(String(arg("test")).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"); tests = tests.filter((x) => t.test(x.title)) }
if (!tests.length) { console.log(`Nobody finished an online test of "${term}" on ${day}.`); await mongoose.disconnect(); process.exit(0) }
if (tests.length > 1) {
    console.log(`More than one test was finished on ${day}. Run again once per test, adding --id <id>:`)
    for (const t of tests) console.log(`  - ${t.title} | ${byTest.get(String(t._id)).length} finished | --id ${t._id}`)
    await mongoose.disconnect(); process.exit(0)
}
const original = tests[0]
const videos = (original.questions || []).filter((q) => q.type === "VIDEO")
console.log(`\nTest: ${original.title} (round ${original.roundNumber || 1}) | ${byTest.get(String(original._id)).length} finished on ${day}`)
if (!videos.length) { console.log("This test has no video question, so there is nothing to make up. Nothing changed."); await mongoose.disconnect(); process.exit(0) }
const existing = await OaAssessment.findOne({ followUpOf: original._id, status: { $ne: "ARCHIVED" } }).select("title status").lean()
if (existing) { console.log(`A follow-up already exists ("${existing.title}", ${existing.status}). Nothing created.`); await mongoose.disconnect(); process.exit(0) }

const minutes = Number(arg("minutes")) || Math.max(15, Math.ceil(videos.reduce((s, q) => s + (q.maxDurationSec || 120), 0) / 60) + 10)
const part = original.aiPart?.enabled && original.aiPart.aiInterviewDriveId ? original.aiPart : null
console.log(`Video question(s): ${videos.map((q) => `"${q.text.slice(0, 60)}" (${q.marks} marks, up to ${q.maxDurationSec || 120}s)`).join("; ")}`)
console.log(`Window: ${when(startAt)} to ${when(endAt)} (flexible), ${minutes} minutes once a candidate starts`)

let aiDrive = null
if (part) {
    aiDrive = await InterviewDrive.findById(part.aiInterviewDriveId).select("title expiryDate rounds.roundNumber rounds.expiryDate").lean()
    const aiRound = (aiDrive?.rounds || []).find((r) => r.roundNumber === (part.roundNumber || 1))
    const dates = [aiDrive?.expiryDate, aiRound?.expiryDate].filter(Boolean).map((d) => new Date(d))
    const closes = dates.length ? new Date(Math.min(...dates)) : null
    console.log(`AI interview: ${aiDrive?.title || part.aiInterviewDriveId} (round ${part.roundNumber || 1}), closes ${when(closes)}`)
    if (closes && closes < endAt) console.log(`  ! It closes before ${when(endAt)}. ${flag("extend-ai") ? "It will be extended." : "Run again with --extend-ai to extend it, or candidates will be shut out of it."}`)
} else console.log("! The original test has no AI interview attached, so only the video question is made up.")

const students = await OaStudent.find({ _id: { $in: byTest.get(String(original._id)).map((a) => a.studentId) } }).select("name email phone rollNumber details").lean()
console.log(`\n${students.length} candidates will get the new test:`)
for (const s of students) console.log(`  - ${s.name} <${s.email}>`)

if (!apply) { console.log("\nDry run - nothing changed. Run again with --apply."); await mongoose.disconnect(); process.exit(0) }

const accountId = original.accountId
const followUp = await OaAssessment.create({
    accountId, title: `${original.title} - Video question and AI interview`, description: original.description || "",
    instructions: `This is the second part of ${original.title}: one video question${part ? " and the AI interview" : ""}. Your marks are added to your score from the earlier test.`,
    roundLabel: "Video and AI interview", followUpOf: original._id, driveId: original.driveId || null, roundNumber: original.roundNumber || 1, kind: "TEST",
    sections: [{ id: videos[0].sectionId, title: "" }],
    questions: videos.map((q) => ({ ...q, sectionId: videos[0].sectionId })),
    settings: { ...(original.settings?.toObject?.() || original.settings || {}), shuffleQuestions: false, aiMarking: false },
    proctoring: original.proctoring?.toObject?.() || original.proctoring,
    schedule: { mode: "FLEXIBLE", startAt, endAt, durationMinutes: minutes, lateEntryMinutes: 10, timezone: "Asia/Kolkata", slots: [] },
    aiPart: part ? { enabled: true, aiInterviewDriveId: part.aiInterviewDriveId, roundNumber: part.roundNumber || 1, when: "AFTER_SUBMIT" } : undefined,
})
console.log(`\nCreated: ${followUp.title} (${followUp._id})`)
const added = await addStudents(accountId, String(followUp._id), { students: students.map((s) => ({ name: s.name, email: s.email, phone: s.phone || undefined, rollNumber: s.rollNumber || "", details: Object.fromEntries(s.details instanceof Map ? s.details : Object.entries(s.details || {})) })) })
await OaStudent.updateMany({ assessmentId: followUp._id }, { $set: { billable: false } })
console.log(`Candidates added: ${added.added}${added.skipped.length ? `; skipped: ${added.skipped.map((x) => `${x.email} (${x.reason})`).join(", ")}` : ""}`)
await publish(accountId, String(followUp._id))
console.log("Published.")

if (aiDrive && flag("extend-ai")) {
    await InterviewDrive.updateOne({ _id: part.aiInterviewDriveId, expiryDate: { $lt: endAt } }, { $set: { expiryDate: endAt } })
    await InterviewDrive.updateOne({ _id: part.aiInterviewDriveId }, { $max: { "rounds.$[r].expiryDate": endAt } }, { arrayFilters: [{ "r.roundNumber": part.roundNumber || 1 }] })
    console.log(`AI interview now closes ${when(endAt)}.`)
}
if (!flag("no-email")) {
    const r = await sendInvites(accountId, String(followUp._id), {})
    console.log(`Emails sent ${r.sent} of ${r.attempted}${r.failed.length ? `; failed: ${r.failed.map((f) => `${f.email} (${f.reason})`).join(", ")}` : ""}`)
}
await mongoose.disconnect()
