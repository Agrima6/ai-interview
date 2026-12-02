/**
 * Builds the AI interview report page from the file `ai-report-data.js` wrote. No database needed.
 *   node scripts/render-ai-report.js data.json report.html [logo-file]
 */
import fs from "node:fs"
import path from "node:path"
import { prepareAiReport, renderAiReportHtml } from "../utils/aiReport.js"

const [dataFile, out, logoFile] = process.argv.slice(2)
if (!dataFile || !out) { console.log("Usage: node scripts/render-ai-report.js data.json report.html [logo-file]"); process.exit(1) }
const data = JSON.parse(fs.readFileSync(dataFile, "utf8"))
const types = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".svg": "image/svg+xml", ".webp": "image/webp" }
const logoDataUri = logoFile && fs.existsSync(logoFile) ? `data:${types[path.extname(logoFile).toLowerCase()] || "image/png"};base64,${fs.readFileSync(logoFile).toString("base64")}` : ""
const prepared = prepareAiReport(data.candidates)
fs.writeFileSync(out, renderAiReportHtml({ data: prepared, brand: { ...data.brand, logoDataUri }, title: data.title, generatedAt: data.generatedAt }))
console.log(`Added ${prepared.summary.added} | finished ${prepared.summary.finished} | not finished ${prepared.pending.length}`)
