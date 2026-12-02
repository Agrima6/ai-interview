/**
 * Builds the report page from the file `drive-report.js --data` wrote. No database needed.
 *   node scripts/render-report.js data.json report.html [logo-file]
 */
import fs from "node:fs"
import path from "node:path"
import { computeReport, renderReportHtml } from "../utils/driveReport.js"

const oaOnly = process.argv.includes("--oa")
const [dataFile, out, logoFile] = process.argv.slice(2).filter((a) => a !== "--oa")
if (!dataFile || !out) { console.log("Usage: node scripts/render-report.js data.json report.html [logo-file] [--oa]"); process.exit(1) }
const data = JSON.parse(fs.readFileSync(dataFile, "utf8"))
const types = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".svg": "image/svg+xml", ".webp": "image/webp" }
const logoDataUri = logoFile && fs.existsSync(logoFile) ? `data:${types[path.extname(logoFile).toLowerCase()] || "image/png"};base64,${fs.readFileSync(logoFile).toString("base64")}` : ""
const report = computeReport({ rows: data.rows, videoMax: data.videoMax, mode: oaOnly ? "oa" : "full" })
fs.writeFileSync(out, renderReportHtml({ report, brand: { ...data.brand, logoDataUri }, title: data.title, subtitle: oaOnly ? "Online test and video question report" : "Assessment report: online test and AI interview", generatedAt: data.generatedAt }))
const s = report.summary
console.log(`Invited ${s.invited} | appeared ${s.appeared} | ranked ${report.ranked.length} | passed ${s.passed} | not passed ${s.failed} | did not appear ${s.absent}`)
