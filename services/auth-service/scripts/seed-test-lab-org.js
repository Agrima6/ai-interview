/**
 * Internal sandbox ("test lab") for the team: one organization where you act as HR, plus ready-made candidate logins.
 *
 *   ALLOW_TEST_LAB=1 node scripts/seed-test-lab-org.js "testlab@yourcompany.com" 'ChooseAPassword'
 *
 * Creates (or reuses, never duplicates):
 *   1. an ACTIVE organization "WorkmateIQ Test Lab" (isTestLab) in the client-service database
 *   2. an HR login for it (CLIENT_ADMIN)  -> sign in at /login, you land in the normal organization dashboard
 *   3. five candidate logins testlab.candidate1..5@example.test with the SAME password (they belong to that organization)
 *
 * Inside the sandbox every candidate is always live (no slot, no resume needed) and can open "View evaluation report" after an
 * interview. Create drives / add candidates exactly as a real HR would: use the testlab.candidateN@example.test addresses
 * (nothing is delivered to them) or any other address. Not billed, not shown to real customers.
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
    await upsertUser(HR_EMAIL, "Test Lab HR", ["CLIENT_ADMIN"])
    for (let i = 1; i <= 5; i++) await upsertUser(`testlab.candidate${i}@example.test`, `Test Candidate ${i}`, ["CANDIDATE"])

    console.log(`
--- WorkmateIQ Test Lab ---
HR login:        ${HR_EMAIL}
Candidate logins: testlab.candidate1@example.test ... testlab.candidate5@example.test
Password (all):  the one you passed
Sign in at https://workmateiq.com/login. As HR create a drive and add a candidate by one of the addresses above, activate it,
then sign in as that candidate (incognito window) to take the interview and open the evaluation report.`)
} finally {
    await clientConn.close()
    await mongoose.disconnect()
}
