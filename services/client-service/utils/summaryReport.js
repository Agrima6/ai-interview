/**
 * A two-page summary of the online test with its video question: results at a glance, how the group did, and the ranked list.
 * Rendering only; the scoring is utils/driveReport.js in "oa" mode, and its rules are printed on the page.
 */
import { computeReport } from "./driveReport.js"

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]))
const initials = (name) => String(name || "?").split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase()
const r1 = (n) => Math.round(n * 10) / 10
const fmt = (n) => (n === null || n === undefined || Number.isNaN(n) ? "-" : Number.isInteger(n) ? String(n) : String(r1(n)))
const avg = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null)

export const renderSummaryHtml = ({ data, brand, title, generatedAt }) => {
    const report = computeReport({ rows: data.rows, videoMax: data.videoMax, mode: "oa" })
    const people = report.ranked; const s = report.summary
    const color = /^#[0-9a-f]{6}$/i.test(brand.color || "") ? brand.color : "#B9141A"
    const logo = brand.logoDataUri ? `<img class="logo" src="${brand.logoDataUri}" alt="">` : `<div class="logo mono">${esc(initials(brand.name))}</div>`
    const mark = report.passMark !== null ? `${report.passMark}%` : report.passMarks.map((m) => `${m}%`).join(" / ")
    const pcts = people.map((p) => p.oaPercent)
    const bins = Array.from({ length: 10 }, () => 0); for (const p of people) bins[Math.min(9, Math.floor(p.oaPercent / 10))] += 1
    const top = Math.max(1, ...bins)
    const hist = `<svg viewBox="0 0 400 120" class="hist">${bins.map((n, i) => { const h = Math.round((n / top) * 78); return `<rect x="${i * 40 + 6}" y="${92 - h}" width="28" height="${h}" rx="3" fill="${color}" opacity="${n ? 0.9 : 0.12}"/>${n ? `<text x="${i * 40 + 20}" y="${87 - h}" text-anchor="middle" font-size="11" font-weight="700" fill="#374151">${n}</text>` : ""}<text x="${i * 40 + 20}" y="108" text-anchor="middle" font-size="9" fill="#6b7280">${i * 10}-${i * 10 + 9}</text>` }).join("")}</svg>`
    // how the group did in each section of the test (the video question is scored apart)
    // Sections are grouped by name: a drive can hold several tests whose sections are called the same.
    const byTitle = new Map(); for (const [id, name] of Object.entries(data.sections)) byTitle.set(name, [...(byTitle.get(name) || []), id])
    const secStats = [...byTitle].map(([name, ids]) => {
        const qs = Object.values(data.questions).filter((q) => ids.includes(q.sectionId) && q.type !== "VIDEO")
        const per = people.map((p) => { const r = data.rows.find((x) => x.email === p.email); const sat = qs.filter((q) => r?.answers?.[q.id] && r.answers[q.id].m !== null && r.answers[q.id].m !== undefined); const max = sat.reduce((t, q) => t + q.marks, 0); return max ? (sat.reduce((t, q) => t + r.answers[q.id].m, 0) / max) * 100 : null }).filter((x) => x !== null)
        return { name, count: Math.round(qs.length / ids.length), pct: per.length ? r1(avg(per)) : null }
    }).filter((x) => x.count && x.pct !== null)
    const avgVideo = avg(people.map((p) => (p.video / report.videoMax) * 100))
    const passRate = s.appeared ? Math.round((s.passed / s.appeared) * 100) : 0
    const attendance = s.invited ? Math.round((s.appeared / s.invited) * 100) : 0
    const best = people[0]; const median = people.length ? [...pcts].sort((a, b) => a - b)[Math.floor(pcts.length / 2)] : null
    const row = (p) => `<tr class="${p.result === "PASS" ? "pass" : "fail"}"><td class="num rank">${p.rank}</td><td><b>${esc(p.name)}</b></td><td class="meta">${esc(p.email)}</td><td class="meta">${esc(p.phone || "")}</td><td class="num">${fmt(p.oaScore)}/${fmt(p.maxScore)}</td><td class="num">${fmt(p.video)}/${fmt(report.videoMax)}</td><td class="num total">${fmt(p.oaPercent)}%</td><td><span class="pill ${p.result.toLowerCase()}">${p.result === "PASS" ? "Passed" : "Not passed"}</span></td></tr>`
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)} - Summary</title>
<style>
:root{--brand:${color};--ink:#111827;--mut:#6b7280;--line:#e5e7eb;--ok:#15803d;--okbg:#ecfdf3;--bad:#b91c1c;--badbg:#fef2f2;--soft:#f8fafc}
@page{size:A4 portrait;margin:11mm 11mm 12mm}
*{box-sizing:border-box}html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;font-family:${brand.fontFamily ? `"${esc(brand.fontFamily)}",` : ""}Inter,"Segoe UI",system-ui,sans-serif;color:var(--ink);font-size:10.5px;line-height:1.4}
.watermark{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;z-index:0;pointer-events:none}.watermark img{width:340px;height:340px;object-fit:contain;opacity:.05;filter:grayscale(1)}
.page{position:relative;z-index:1}.p1{break-after:page}
header.top{display:flex;align-items:center;gap:14px;padding-bottom:9px;border-bottom:3px solid var(--brand)}.logo{height:46px;max-width:150px;object-fit:contain}.logo.mono{width:46px;border-radius:10px;background:var(--brand);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:17px}
header h1{margin:0;font-size:19px}header p{margin:2px 0 0;color:var(--mut)}header .right{margin-left:auto;text-align:right;color:var(--mut);font-size:9.5px}header .right b{display:block;color:var(--ink);font-size:11px}
.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:12px 0}.kpi{border:1px solid var(--line);border-radius:10px;padding:8px 11px}.kpi small{display:block;color:var(--mut);font-size:9px;text-transform:uppercase;letter-spacing:.04em;font-weight:600}.kpi b{font-size:22px}.kpi span{display:block;color:var(--mut);font-size:9.5px}.kpi.ok b{color:var(--ok)}.kpi.bad b{color:var(--bad)}.kpi.brand b{color:var(--brand)}
.how{background:var(--soft);border:1px solid var(--line);border-left:4px solid var(--brand);border-radius:8px;padding:7px 12px;color:#374151;font-size:10px}.how ul{margin:3px 0 0;padding-left:16px}
h2{font-size:13px;margin:15px 0 6px}h3{font-size:10.5px;margin:0 0 6px;color:var(--brand);text-transform:uppercase;letter-spacing:.04em}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:12px}.box{border:1px solid var(--line);border-radius:10px;padding:10px 12px}.hist{width:100%;height:130px}
table{width:100%;border-collapse:collapse}td{padding:4px 7px;border-bottom:1px solid var(--line)}th{background:var(--brand);color:#fff;text-align:left;font-size:9px;padding:5px 7px}th.num{text-align:right}.num{text-align:right;font-variant-numeric:tabular-nums}.meta{color:var(--mut);font-size:9px}
.bar{display:inline-block;height:7px;border-radius:4px;background:var(--brand);vertical-align:middle;margin-right:6px}
.split{display:flex;height:16px;border-radius:8px;overflow:hidden;margin:6px 0}.split i{display:block}.legend{display:flex;gap:14px;color:var(--mut);font-size:9.5px}.dot{display:inline-block;width:9px;height:9px;border-radius:3px;margin-right:4px}
ul.obs{margin:0;padding-left:16px}ul.obs li{margin:3px 0}
tr.pass td{background:var(--okbg)}tr.fail td{background:var(--badbg)}tr.pass td:first-child{box-shadow:inset 3px 0 0 var(--ok)}tr.fail td:first-child{box-shadow:inset 3px 0 0 var(--bad)}.rank{font-weight:800;color:var(--mut)}.total{font-weight:800}
.pill{display:inline-block;padding:1px 8px;border-radius:99px;font-size:8.5px;font-weight:700}.pill.pass{background:#bbf7d0;color:#14532d}.pill.fail{background:#fecaca;color:#7f1d1d}
.absent{font-size:9.5px;color:#374151;margin:4px 0}.cnt{font-weight:600;font-size:9.5px;background:var(--soft);border:1px solid var(--line);border-radius:99px;padding:0 8px;margin-left:5px;color:var(--mut)}
footer{margin-top:10px;color:#9ca3af;font-size:9px;border-top:1px solid var(--line);padding-top:5px}
</style></head><body>
${brand.logoDataUri ? `<div class="watermark" aria-hidden="true"><img src="${brand.logoDataUri}" alt=""></div>` : ""}
<div class="page p1">
<header class="top">${logo}<div><h1>${esc(title)}</h1><p>Online test and video question: summary</p></div><div class="right"><b>${esc(brand.name)}</b>Prepared ${esc(generatedAt)}</div></header>
<section class="kpis"><div class="kpi"><small>Invited</small><b>${s.invited}</b></div><div class="kpi"><small>Appeared</small><b>${s.appeared}</b><span>${attendance}% of those invited</span></div><div class="kpi ok"><small>Passed</small><b>${s.passed}</b><span>${passRate}% of those who appeared</span></div><div class="kpi bad"><small>Not passed</small><b>${s.failed}</b><span>pass mark ${esc(mark)}</span></div>
<div class="kpi"><small>Did not appear</small><b>${s.absent}</b></div><div class="kpi brand"><small>Average score</small><b>${fmt(s.averageTotal)}%</b></div><div class="kpi"><small>Highest</small><b>${fmt(s.top)}%</b><span>${esc(best?.name || "")}</span></div><div class="kpi"><small>Middle score</small><b>${fmt(median)}%</b></div></section>
<div class="how"><b>How the score is worked out</b><ul><li>Online test marks include the video question (${fmt(report.videoMax)} marks). Where a reviewer entered no mark, the video was scored ${fmt(report.videoMax * 0.6)} to ${fmt(report.videoMax * 0.9)} by the candidate's performance in the rest of the test, as instructed by HR.</li><li>Score = test + video marks as a percentage of full marks. The pass mark is set by HR: ${esc(mark)}.</li></ul></div>
<h2>How the group did</h2>
<div class="grid2"><div class="box"><h3>Score spread</h3>${hist}<div class="meta">Candidates in each band of score (out of 100).</div></div>
<div class="box"><h3>Result</h3><div class="split"><i style="width:${passRate}%;background:#16a34a"></i><i style="flex:1;background:#dc2626"></i></div><div class="legend"><span><i class="dot" style="background:#16a34a"></i>Passed ${s.passed}</span><span><i class="dot" style="background:#dc2626"></i>Not passed ${s.failed}</span></div>
<h3 style="margin-top:12px">Average by part of the test</h3><table><tbody>${secStats.map((x) => `<tr><td>${esc(x.name)} <span class="meta">(${x.count} questions)</span></td><td class="num"><span class="bar" style="width:${Math.round(x.pct * 0.8)}px"></span>${fmt(x.pct)}%</td></tr>`).join("")}<tr><td>Video question <span class="meta">(assigned marks)</span></td><td class="num"><span class="bar" style="width:${Math.round((avgVideo || 0) * 0.8)}px"></span>${fmt(avgVideo)}%</td></tr></tbody></table></div></div>
<h2>Key points</h2><ul class="obs"><li><b>${s.appeared} of ${s.invited}</b> candidates appeared (${attendance}%); ${s.absent} did not.</li><li><b>${s.passed} of ${s.appeared}</b> reached the pass mark of ${esc(mark)}; the top score is ${fmt(s.top)}% (${esc(best?.name || "-")}) and the middle score is ${fmt(median)}%.</li>${secStats.length > 1 ? `<li>The group did best in <b>${esc([...secStats].sort((a, b) => b.pct - a.pct)[0].name)}</b> (${fmt([...secStats].sort((a, b) => b.pct - a.pct)[0].pct)}% on average) and found <b>${esc([...secStats].sort((a, b) => a.pct - b.pct)[0].name)}</b> hardest (${fmt([...secStats].sort((a, b) => a.pct - b.pct)[0].pct)}%).</li>` : ""}<li>The AI interview is reported separately.</li></ul>
</div>
<div class="page">
<h2 style="margin-top:0">Ranking: online test and video <span class="cnt">${people.length} candidates</span></h2>
<table><thead><tr><th class="num" style="width:5%">#</th><th>Candidate</th><th>Email</th><th>Phone</th><th class="num">Test</th><th class="num">Video</th><th class="num">Score</th><th>Result</th></tr></thead><tbody>${people.map(row).join("")}</tbody></table>
${report.absent.length ? `<h2>Did not appear <span class="cnt">${report.absent.length}</span></h2><div class="absent">${report.absent.map((p) => esc(p.name)).join(", ")}</div>` : ""}
<footer>${esc(brand.name)} - ${esc(title)} - Prepared ${esc(generatedAt)} with WorkmateIQ</footer>
</div></body></html>`
}
