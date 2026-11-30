/**
 * Why does saving this drive fail with "Some details are missing or not valid"? READ-ONLY: loads the drive and runs the
 * database's own validation in memory, printing the exact fields that fail. It saves nothing.
 *
 *   node scripts/validate-drive.js --id 6b0302321479f35fdc2b323e
 */
import "dotenv/config"
import mongoose from "mongoose"
import { InterviewDrive } from "../models/interviewDrive.model.js"

const i = process.argv.indexOf("--id"); const id = i >= 0 ? process.argv[i + 1] : ""
if (!mongoose.isValidObjectId(id)) { console.log("Usage: node scripts/validate-drive.js --id <drive id from the page address>"); process.exit(1) }
await mongoose.connect(process.env.MONGODB_URL)
const drive = await InterviewDrive.findById(id)
if (!drive) { console.log("No drive with that id."); await mongoose.disconnect(); process.exit(0) }
console.log(`${drive.title} | status ${drive.status} | ${drive.rounds?.length || 0} round(s)`)
try { await drive.validate(); console.log("The drive as stored is valid.") } catch (e) {
    console.log("Fails validation:")
    for (const [path, err] of Object.entries(e.errors || {})) console.log(`- ${path}: ${err.kind || err.name} (${err.message})`)
}
for (const r of drive.rounds || []) console.log(`round ${r.roundNumber}: expiryDate ${r.expiryDate ? r.expiryDate.toISOString() : "MISSING"} | ${r.candidates?.length || 0} candidates`)
await mongoose.disconnect()
