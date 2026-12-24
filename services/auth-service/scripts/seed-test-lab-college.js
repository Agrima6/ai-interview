/**
 * College Lab: an internal sandbox COLLEGE (placement cell) for trying campus AI interviews, separate from the company Test Lab.
 *
 *   ALLOW_TEST_LAB=1 node scripts/seed-test-lab-college.js "college.lab@workmateiq.com" 'ChooseAPassword'
 *
 * Creates (or reuses, never duplicates) an ACTIVE COLLEGE "WorkmateIQ College Lab" (isTestLab) and ONE login holding both
 * hats (CLIENT_ADMIN + CANDIDATE): sign in at /login, land on /test-lab, choose "Act as College" (company drives: pick one of
 * 30 recruiters, edit its questions, choose year / semester / branch and student emails) or "Act as Student" (take the interview).
 * Inside the sandbox every student is always live and can open the evaluation report. Not billed. Production needs ALLOW_TEST_LAB=1.
 */
import "dotenv/config"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import mongoose from "mongoose"
import dotenv from "dotenv"
import bcrypt from "bcryptjs"
import User from "../models/user.model.js"

if (process.env.NODE_ENV === "production" && process.env.ALLOW_TEST_LAB !== "1") { console.error("Set ALLOW_TEST_LAB=1 to seed the college lab in production."); process.exit(1) }
const here = path.dirname(fileURLToPath(import.meta.url))
const clientEnv = dotenv.parse(fs.readFileSync(path.resolve(here, "../../client-service/.env")))
const EMAIL = String(process.argv[2] || "").trim().toLowerCase()
const PASSWORD = process.argv[3]
if (!EMAIL.includes("@") || !PASSWORD || PASSWORD.length < 8) { console.error("Usage: node scripts/seed-test-lab-college.js login@email 'Password(8+ chars)'"); process.exit(1) }
const NAME = "WorkmateIQ College Lab"
const oid = () => new mongoose.Types.ObjectId()

const clientConn = await mongoose.createConnection(clientEnv.MONGODB_URL).asPromise()
await mongoose.connect(process.env.MONGODB_URL)
try {
    const clients = clientConn.collection("clients")
    let client = await clients.findOne({ name: NAME, type: "COLLEGE" })
    if (!client) {
        const doc = {
            onboardingId: oid(), registrationId: oid(), tenantId: null, type: "COLLEGE", name: NAME,
            primaryContact: { name: "College Lab Admin", email: EMAIL, phone: "9000000000" },
            branding: { logoFileId: null, logoUrl: null, primaryColor: null, secondaryColor: null, fontFamily: null },
            smtp: { encryption: "TLS", configured: false }, status: "ACTIVE", subdomain: "college-lab", isTestLab: true,
            createdAt: new Date(), updatedAt: new Date(),
        }
        const { insertedId } = await clients.insertOne(doc)
        client = { ...doc, _id: insertedId }
        console.log("created college:", NAME)
    } else {
        await clients.updateOne({ _id: client._id }, { $set: { isTestLab: true, status: "ACTIVE" } })
        console.log("college already exists - reused")
    }
    let user = await User.findOne({ emailNormalized: EMAIL })
    if (user && String(user.tenantId) !== String(client._id) && !(user.roles || []).every((r) => r === "CANDIDATE")) throw new Error(`${EMAIL} already belongs to another account - use a different address.`)
    const passwordHash = await bcrypt.hash(PASSWORD, 10)
    if (!user) await User.create({ email: EMAIL, emailNormalized: EMAIL, displayName: "College Lab", passwordHash, roles: ["CLIENT_ADMIN", "CANDIDATE"], tenantId: client._id, mustChangePassword: false })
    else { Object.assign(user, { roles: ["CLIENT_ADMIN", "CANDIDATE"], tenantId: client._id, passwordHash, mustChangePassword: false, status: "ACTIVE" }); await user.save() }
    console.log(`
--- WorkmateIQ College Lab ---
Login:    ${EMAIL}   (password: the one you passed)
Sign in at https://workmateiq.com/login -> "Act as College" (Company Drives) or "Act as Student".
In Company Drives pick a company, add ${EMAIL} as the student, then switch to Student to take it.`)
} finally {
    await clientConn.close()
    await mongoose.disconnect()
}
