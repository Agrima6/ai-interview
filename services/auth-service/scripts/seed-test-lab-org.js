/**
 * Internal sandbox ("test lab") for the team: one organization where you act as HR, plus ready-made candidate logins.
 *
 *   ALLOW_TEST_LAB=1 node scripts/seed-test-lab-org.js "testlab@yourcompany.com" 'ChooseAPassword'
 *
 * Creates (or reuses, never duplicates):
 *   1. an ACTIVE organization "WorkmateIQ Test Lab" (isTestLab) in the client-service database
 *   2. ONE login holding both hats (CLIENT_ADMIN + CANDIDATE) -> sign in at /login, you land on /test-lab and choose
 *      "Act as HR" or "Act as Candidate"; a switcher stays on every page
 *   3. a ready "Sandbox interview" drive with that same login as its candidate, so "Act as Candidate" works at once
 *
 * Inside the sandbox every candidate is always live (no slot, no resume needed) and can open "View evaluation report" after an
 * interview. To test a drive you create as HR, add the same login email as a candidate in it. Not billed, not shown to real customers.
 * Runs in production only with ALLOW_TEST_LAB=1.
 */
import "dotenv/config"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import mongoose from "mongoose"
import dotenv from "dotenv"
import bcrypt from "bcryptjs"
import User from "../models/user.model.js"

if (process.env.NODE_ENV === "production" && process.env.ALLOW_TEST_LAB !== "1") { console.error("Set ALLOW_TEST_LAB=1 to seed the test lab in production."); process.exit(1) }
const here = path.dirname(fileURLToPath(import.meta.url))
const clientEnv = dotenv.parse(fs.readFileSync(path.resolve(here, "../../client-service/.env")))
const HR_EMAIL = String(process.argv[2] || "").trim().toLowerCase()
const PASSWORD = process.argv[3]
if (!HR_EMAIL.includes("@") || !PASSWORD || PASSWORD.length < 8) { console.error("Usage: node scripts/seed-test-lab-org.js hr@email 'Password(8+ chars)'"); process.exit(1) }
const NAME = "WorkmateIQ Test Lab"
const oid = () => new mongoose.Types.ObjectId()

const clientConn = await mongoose.createConnection(clientEnv.MONGODB_URL).asPromise()
await mongoose.connect(process.env.MONGODB_URL)
try {
    const clients = clientConn.collection("clients")
    let client = await clients.findOne({ name: NAME, type: "ORGANIZATION" })
    if (!client) {
        const doc = {
            onboardingId: oid(), registrationId: oid(), tenantId: null, type: "ORGANIZATION", name: NAME,
            primaryContact: { name: "Test Lab Admin", email: HR_EMAIL, phone: "9000000000" },
            branding: { logoFileId: null, logoUrl: null, primaryColor: null, secondaryColor: null, fontFamily: null },
            smtp: { encryption: "TLS", configured: false }, status: "ACTIVE", subdomain: "test-lab", isTestLab: true,
            createdAt: new Date(), updatedAt: new Date(),
        }
        const { insertedId } = await clients.insertOne(doc)
        client = { ...doc, _id: insertedId }
        console.log("created organization:", NAME)
    } else {
        await clients.updateOne({ _id: client._id }, { $set: { isTestLab: true, status: "ACTIVE" } })
        console.log("organization already exists - reused")
    }

    const upsertUser = async (email, displayName, roles) => {
        const hash = await bcrypt.hash(PASSWORD, 10)
        let user = await User.findOne({ emailNormalized: email })
        if (user && String(user.tenantId) !== String(client._id) && !(user.roles || []).every((r) => r === "CANDIDATE")) {
            throw new Error(`${email} already belongs to another account - use a different address for the test lab.`)
        }
        if (!user) {
            await User.create({ email, emailNormalized: email, displayName, passwordHash: hash, roles, tenantId: client._id, mustChangePassword: false })
        } else {
            Object.assign(user, { roles, tenantId: client._id, passwordHash: hash, mustChangePassword: false, status: "ACTIVE" })
            await user.save()
        }
    }
    await upsertUser(HR_EMAIL, "Test Lab", ["CLIENT_ADMIN", "CANDIDATE"])

    // A ready interview so "Act as Candidate" works immediately.
    const tenantId = String(client._id), drives = clientConn.collection("interviewdrives"), now = new Date()
    if (!(await drives.findOne({ tenantId, title: "Sandbox interview" }))) {
        const period = { startDate: new Date(Date.now() - 86400000), expiryDate: new Date("2099-12-31T23:59:59.000Z") }
        await drives.insertOne({
            tenantId, title: "Sandbox interview", roleCategory: "SOFTWARE_ENGINEERING", department: "Engineering", experienceLevel: "1-3 yrs (Junior)",
            totalRounds: 1, currentRound: 1, roundType: "Technical", status: "ACTIVE", ...period, candidatesCount: 1, deletedAt: null,
            rounds: [{
                _id: oid(), roundNumber: 1, title: "Round 1: Sandbox", type: "Technical", status: "ACTIVE", ...period, createdAt: now,
                candidates: [{ id: "sandbox-candidate", name: "Test Lab", email: HR_EMAIL, status: "SCHEDULED", aiScore: 0, malpracticeFlags: 0, violations: [], preferredLanguage: "en", demoAlwaysLive: true }],
            }],
            createdAt: now, updatedAt: now,
        })
        console.log("created drive: Sandbox interview")
    }

    console.log(`
--- WorkmateIQ Test Lab ---
Login:    ${HR_EMAIL}   (password: the one you passed)
Sign in at https://workmateiq.com/login -> choose "Act as HR" or "Act as Candidate"; switch any time from the bar at the bottom left.
To test a drive you create as HR, add ${HR_EMAIL} as a candidate in it.`)
} finally {
    await clientConn.close()
    await mongoose.disconnect()
}
