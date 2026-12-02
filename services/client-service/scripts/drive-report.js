/**
 * A branded, ranked report of a hiring drive as one HTML page that prints to PDF. READ-ONLY: nothing in the database changes.
 *
 *   node scripts/drive-report.js --org nifco --title "GET Campus Hiring" --out /tmp/nifco-report.html
 *
 * --title is part of the test names to include (all matching tests are combined, one row per candidate).
 * Scoring rules are described on the report itself: see utils/driveReport.js.
 */
import "dotenv/config"
import fs from "node:fs"
import mongoose from "mongoose"
import { OaAccount, OaAssessment } from "../models/oa.model.js"
import { resultRowsOf } from "../services/oaAssessment.service.js"
import { brandForAccount, findClientByTenant, publicApiUrl } from "../services/oaBrand.service.js"
import { computeReport, renderReportHtml } from "../utils/driveReport.js"

const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i >= 0 ? process.argv[i + 1] : undefined }
const term = arg("org"); const titleTerm = arg("title"); const out = arg("out") || "/tmp/drive-report.html"
if (!term || !titleTerm) { console.log('Usage: node scripts/drive-report.js --org <part of the organization name> --title <part of the test name> [--out file.html] [--name "Report title"] [--data file.json] [--detail "Branch"]'); process.exit(1) }
const rx = (t) => new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i")

await mongoose.connect(process.env.MONGODB_URL)
const accounts = await OaAccount.find({ orgName: rx(term) }).lean()
const tests = await OaAssessment.find({ accountId: { $in: accounts.map((a) => a._id) }, title: rx(titleTerm), kind: "TEST", status: "PUBLISHED", followUpOf: null }).lean()
if (!tests.length) { console.log("No published test matches."); await mongoose.disconnect(); process.exit(0) }
console.log(`Tests included: ${tests.map((t) => t.title).join(" | ")} (${tests.length})`)

const byEmail = new Map()
for (const t of tests) {
    const passPercent = t.settings?.passPercent ?? 40
    for (const r of await resultRowsOf(t)) {
        const row = { ...r, passPercent, aiStatus: r.aiResult?.status || null, aiScore: r.aiResult?.score ?? null }
        const key = String(r.email || "").toLowerCase(); const had = byEmail.get(key)
        if (!had || (["SUBMITTED", "AUTO_SUBMITTED", "TERMINATED"].includes(row.status) && !["SUBMITTED", "AUTO_SUBMITTED", "TERMINATED"].includes(had.status))) byEmail.set(key, row)
    }
}
const videoMax = tests[0].questions.filter((q) => q.type === "VIDEO").reduce((s, q) => s + q.marks, 0) || 10
const report = computeReport({ rows: [...byEmail.values()], videoMax })

const account = accounts.find((a) => String(a._id) === String(tests[0].accountId))
const brand = await brandForAccount(account)
const client = await findClientByTenant(account.tenantId)
let logoDataUri = ""
if (brand.logoPath) {
    try {
        const res = await fetch(`${publicApiUrl()}${brand.logoPath}`)
        if (res.ok) logoDataUri = `data:${res.headers.get("content-type") || "image/png"};base64,${Buffer.from(await res.arrayBuffer()).toString("base64")}`
    } catch (error) { console.log(`(could not load the logo: ${error.message})`) }
}
const generatedAt = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "long" }).format(new Date())
if (arg("data")) {
    // The raw rows, so the page can be built anywhere (scripts/render-report.js) without database access.
    const data = { rows: [...byEmail.values()].map((r) => ({ name: r.name, email: r.email, phone: r.phone, rollNumber: r.rollNumber, status: r.status, score: r.score, maxScore: r.maxScore, passPercent: r.passPercent, adminDecision: r.adminDecision, followUp: r.followUp, aiStatus: r.aiStatus, aiScore: r.aiScore })), videoMax, brand: { name: brand.name, color: client?.branding?.primaryColor || brand.color, fontFamily: client?.branding?.fontFamily || "", logoPath: brand.logoPath, accountId: String(account._id) }, title: arg("name") || tests[0].title, generatedAt }
    fs.writeFileSync(arg("data"), JSON.stringify(data))
    console.log(`Data written to ${arg("data")}`)
}
const html = renderReportHtml({ report, brand: { name: brand.name, color: client?.branding?.primaryColor || brand.color, fontFamily: client?.branding?.fontFamily || "", logoDataUri }, title: arg("name") || tests[0].title, subtitle: "Assessment report: online test and AI interview", generatedAt, detailKey: arg("detail") })
fs.writeFileSync(out, html)
const s = report.summary
console.log(`Invited ${s.invited} | appeared ${s.appeared} | ranked ${report.ranked.length} | passed ${s.passed} | not passed ${s.failed} | AI pending ${s.awaitingAi} | did not appear ${s.absent}`)
console.log(`Written to ${out}${logoDataUri ? "" : "  (no logo found: a monogram is used)"}`)
await mongoose.disconnect()
