/**
 * Internal test lab: lets teammates sign in as candidates, take a real AI interview as often as they like, and read the
 * evaluation report afterwards ("View evaluation report (internal test)" on their candidate home page).
 *
 *   ALLOW_TEST_LAB=1 node scripts/seed-test-lab.js "Internal Test Lab" alice@co.com bob@co.com ...
 *
 * Each email must already be a candidate account (add them as candidates to any drive of your own organization first:
 * that creates the login and emails the temporary password). The script then gives each of them an always-live test
 * interview that resets itself after every run. Test interviews are never billed and never counted as real results
 * (demoAlwaysLive). Safe to run repeatedly. Runs in production only with ALLOW_TEST_LAB=1.
 */
import "dotenv/config"
import mongoose from "mongoose"
import { InterviewDrive } from "../models/interviewDrive.model.js"

const [title, ...rawEmails] = process.argv.slice(2)
const emails = [...new Set(rawEmails.map((e) => e.toLowerCase().trim()).filter(Boolean))]
const DAY = 24 * 3600 * 1000

const run = async () => {
    if (!title || !emails.length) throw new Error('Usage: node scripts/seed-test-lab.js "Drive title" email1 email2 ...')
    if (process.env.NODE_ENV === "production" && process.env.ALLOW_TEST_LAB !== "1") throw new Error("Set ALLOW_TEST_LAB=1 to seed the test lab in production.")
    await mongoose.connect(process.env.MONGODB_URL)
    const now = Date.now()
    const period = { startDate: new Date(now - DAY), expiryDate: new Date("2099-12-31T23:59:59.000Z") }

    for (const email of emails) {
        const known = await InterviewDrive.find({ "rounds.candidates.email": email }).sort({ createdAt: -1 }).limit(20)
        if (!known.length) { console.log(`SKIPPED ${email}: not a candidate in any drive yet - add them to a drive first (creates the login).`); continue }
        const tenantId = known[0].tenantId
        const sample = known.flatMap((d) => d.rounds.flatMap((r) => r.candidates)).find((c) => c.email === email)
        const fresh = {
            name: sample?.name || email.split("@")[0], email, phone: sample?.phone, exp: sample?.exp || "2",
            status: "SCHEDULED", interviewSlot: new Date(now + 5 * 60 * 1000), attemptedDate: undefined, aiScore: 0, malpracticeFlags: 0,
            resumeFilename: sample?.resumeFilename || null, resumeOriginalName: sample?.resumeOriginalName || "resume.pdf",
            preferredLanguage: sample?.preferredLanguage || "en", violations: [], agentInterviewId: null, agentReport: null, recordingFilename: null,
            demoAlwaysLive: true,
        }
        let drive = await InterviewDrive.findOne({ tenantId, title })
        if (!drive) {
            drive = new InterviewDrive({
                tenantId, title, roleCategory: "SOFTWARE_ENGINEERING", department: "Engineering", experienceLevel: "1-3 yrs (Junior)",
                roundType: "Technical", status: "ACTIVE", ...period,
                rounds: [{ roundNumber: 1, title: "Round 1: Internal test", type: "Technical", status: "ACTIVE", ...period, candidates: [fresh] }],
            })
        } else {
            const round = drive.rounds[0]
            Object.assign(drive, { status: "ACTIVE", ...period }); Object.assign(round, { status: "ACTIVE", ...period })
            const existing = round.candidates.find((c) => c.email === email)
            if (existing) Object.assign(existing, fresh); else round.candidates.push(fresh)
        }
        await drive.save()
        console.log(`READY ${email}  ->  "${title}" (${drive._id}) in organization ${tenantId}`)
    }
    await mongoose.disconnect()
}
run().catch(async (err) => { console.error("Test lab seeding failed:", err.message); await mongoose.disconnect().catch(() => {}); process.exit(1) })
