/**
 * Builds the two-page combined summary (test + video + AI interview) from the file `combined-report-data.js` wrote.
 *   node scripts/render-combined-summary.js data.json summary.html [logo-file]
 */
import fs from "node:fs"
import path from "node:path"
import { renderCombinedSummaryHtml } from "../utils/combinedSummary.js"

const [dataFile, out, logoFile] = process.argv.slice(2)
if (!dataFile || !out) { console.log("Usage: node scripts/render-combined-summary.js data.json summary.html [logo-file]"); process.exit(1) }
const data = JSON.parse(fs.readFileSync(dataFile, "utf8"))
const types = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".svg": "image/svg+xml", ".webp": "image/webp" }
const logoDataUri = logoFile && fs.existsSync(logoFile) ? `data:${types[path.extname(logoFile).toLowerCase()] || "image/png"};base64,${fs.readFileSync(logoFile).toString("base64")}` : ""
fs.writeFileSync(out, renderCombinedSummaryHtml({ data, brand: { ...data.brand, logoDataUri }, title: data.title, generatedAt: data.generatedAt }))
console.log("Written.")
