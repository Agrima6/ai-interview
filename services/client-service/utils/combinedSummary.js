/**
 * A two-page summary of the whole drive: online test + video question + AI interview together. Rendering only; the numbers are
 * those of utils/combinedReport.js (scoring rules of utils/driveReport.js, printed on the page).
 */
import { analyse } from "./combinedReport.js"

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]))
const initials = (name) => String(name || "?").split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase()
const r1 = (n) => Math.round(n * 10) / 10
const fmt = (n) => (n === null || n === undefined || Number.isNaN(n) ? "-" : Number.isInteger(n) ? String(n) : String(r1(n)))
const avg = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null)

export const renderCombinedSummaryHtml = ({ data, brand, title, generatedAt }) => {
    const a = analyse(data); const { report } = a; const s = report.summary; const people = a.people
    const color = /^#[0-9a-f]{6}$/i.test(brand.color || "") ? brand.color : "#B9141A"
    const logo = brand.logoDataUri ? `<img class="logo" src="${brand.logoDataUri}" alt="">` : `<div class="logo mono">${esc(initials(brand.name))}</div>`
    const mark = report.passMark !== null ? `${report.passMark}%` : report.passMarks.map((m) => `${m}%`).join(" / ")
    const attendance = s.invited ? Math.round((s.appeared / s.invited) * 100) : 0
    const passRate = s.appeared ? Math.round((s.passed / s.appeared) * 100) : 0
    const bins = Array.from({ length: 10 }, () => 0); for (const p of people) bins[Math.min(9, Math.floor(p.total / 10))] += 1
    const top = Math.max(1, ...bins)
    const hist = `<svg viewBox="0 0 400 120" class="hist">${bins.map((n, i) => { const h = Math.round((n / top) * 78); return `<rect x="${i * 40 + 6}" y="${92 - h}" width="28" height="${h}" rx="3" fill="${color}" opacity="${n ? 0.9 : 0.12}"/>${n ? `<text x="${i * 40 + 20}" y="${87 - h}" text-anchor="middle" font-size="11" font-weight="700" fill="#374151">${n}</text>` : ""}<text x="${i * 40 + 20}" y="108" text-anchor="middle" font-size="9" fill="#6b7280">${i * 10}-${i * 10 + 9}</text>` }).join("")}</svg>`
    const avgOa = avg(people.map((p) => p.oaPercent)); const avgAi = avg(people.map((p) => p.aiRaw))
    const best = people[0]
    const row = (p) => `<tr class="${p.result === "PASS" ? "pass" : "fail"}"><td class="num rank">${p.rank}</td><td><b>${esc(p.name)}</b></td><td class="meta">${esc(p.email)}</td><td class="meta">${esc(p.phone || "")}</td><td class="num">${fmt(p.oaPercent)}%</td><td class="num">${p.aiTaken ? `${fmt(p.aiRaw)}%` : '<span class="muted">not taken</span>'}</td><td class="num total">${fmt(p.total)}</td><td><span class="pill ${p.result.toLowerCase()}">${p.result === "PASS" ? "Passed" : "Not passed"}</span></td></tr>`
    const quad = (t, list) => `<div class="quad"><b>${t}</b><span class="cnt">${list.length}</span></div>`
    const sorted = [...a.sectionStats].sort((x, y) => y.pct - x.pct)
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)} - Combined summary</title>
<style>
:root{--brand:${color};--ink:#111827;--mut:#6b7280;--line:#e5e7eb;--ok:#15803d;--okbg:#ecfdf3;--bad:#b91c1c;--badbg:#fef2f2;--soft:#f8fafc}
@page{size:A4 portrait;margin:11mm 11mm 12mm}
*{box-sizing:border-box}html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;font-family:${brand.fontFamily ? `"${esc(brand.fontFamily)}",` : ""}Inter,"Segoe UI",system-ui,sans-serif;color:var(--ink);font-size:10.5px;line-height:1.4}
.watermark{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;z-index:0;pointer-events:none}.watermark img{width:340px;height:340px;object-fit:contain;opacity:.05;filter:grayscale(1)}
.page{position:relative;z-index:1}.p1{break-after:page}
header.top{display:flex;align-items:center;gap:14px;padding-bottom:9px;border-bottom:3px solid var(--brand)}.logo{height:46px;max-width:150px;object-fit:contain}.logo.mono{width:46px;border-radius:10px;background:var(--brand);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:17px}
header h1{margin:0;font-size:19px}header p{margin:2px 0 0;color:var(--mut)}header .right{margin-left:auto;text-align:right;color:var(--mut);font-size:9.5px}header .right b{display:block;color:var(--ink);font-size:11px}
.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin:9px 0}.kpi{border:1px solid var(--line);border-radius:10px;padding:6px 10px}.kpi small{display:block;color:var(--mut);font-size:9px;text-transform:uppercase;letter-spacing:.04em;font-weight:600}.kpi b{font-size:19px}.kpi span{display:block;color:var(--mut);font-size:9.5px}.kpi.ok b{color:var(--ok)}.kpi.bad b{color:var(--bad)}.kpi.brand b{color:var(--brand)}
.how{background:var(--soft);border:1px solid var(--line);border-left:4px solid var(--brand);border-radius:8px;padding:7px 12px;color:#374151;font-size:10px}.how ul{margin:3px 0 0;padding-left:16px}
h2{font-size:13px;margin:11px 0 5px}h3{font-size:10.5px;margin:0 0 6px;color:var(--brand);text-transform:uppercase;letter-spacing:.04em}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:12px}.box{border:1px solid var(--line);border-radius:10px;padding:10px 12px}.hist{width:100%;height:96px}
table{width:100%;border-collapse:collapse}td{padding:3px 7px;border-bottom:1px solid var(--line)}th{background:var(--brand);color:#fff;text-align:left;font-size:9px;padding:5px 7px}th.num{text-align:right}.num{text-align:right;font-variant-numeric:tabular-nums}.meta{color:var(--mut);font-size:9px}.muted{color:#9ca3af}
.bar{display:inline-block;height:7px;border-radius:4px;background:var(--brand);vertical-align:middle;margin-right:6px}
.quads{display:grid;grid-template-columns:1fr 1fr;gap:6px}.quad{border:1px solid var(--line);border-radius:8px;padding:6px 9px;background:var(--soft);display:flex;justify-content:space-between;align-items:center;font-size:10px}
.cnt{font-weight:700;font-size:11px;color:var(--brand)}
ul.obs{margin:0;padding-left:16px}ul.obs li{margin:3px 0}
tr.pass td{background:var(--okbg)}tr.fail td{background:var(--badbg)}tr.pass td:first-child{box-shadow:inset 3px 0 0 var(--ok)}tr.fail td:first-child{box-shadow:inset 3px 0 0 var(--bad)}.rank{font-weight:800;color:var(--mut)}.total{font-weight:800}
.pill{display:inline-block;padding:1px 8px;border-radius:99px;font-size:8.5px;font-weight:700}.pill.pass{background:#bbf7d0;color:#14532d}.pill.fail{background:#fecaca;color:#7f1d1d}
.absent{font-size:9.5px;color:#374151;margin:4px 0}.tag{font-weight:600;font-size:9.5px;background:var(--soft);border:1px solid var(--line);border-radius:99px;padding:0 8px;margin-left:5px;color:var(--mut)}
table.rank-t td{padding:2px 7px}.p2 .pill{padding:0 7px}.p2 .meta{font-size:8.5px}footer{margin-top:8px;color:#9ca3af;font-size:9px;border-top:1px solid var(--line);padding-top:5px}
</style></head><body>
${brand.logoDataUri ? `<div class="watermark" aria-hidden="true"><img src="${brand.logoDataUri}" alt=""></div>` : ""}
<div class="page p1">
<header class="top">${logo}<div><h1>${esc(title)}</h1><p>Online test, video question and AI interview: summary</p></div><div class="right"><b>${esc(brand.name)}</b>Prepared ${esc(generatedAt)}</div></header>
<section class="kpis"><div class="kpi"><small>Invited</small><b>${s.invited}</b></div><div class="kpi"><small>Appeared</small><b>${s.appeared}</b><span>${attendance}% of those invited</span></div><div class="kpi ok"><small>Passed</small><b>${s.passed}</b><span>${passRate}% of those who appeared</span></div><div class="kpi bad"><small>Not passed</small><b>${s.failed}</b><span>pass mark ${esc(mark)}</span></div>
<div class="kpi"><small>Did not appear</small><b>${s.absent}</b></div><div class="kpi"><small>Avg test + video</small><b>${fmt(avgOa)}%</b></div><div class="kpi"><small>Avg AI interview</small><b>${fmt(avgAi)}%</b></div><div class="kpi brand"><small>Avg total</small><b>${fmt(s.averageTotal)}</b><span>top ${fmt(s.top)} (${esc(best?.name || "")})</span></div></section>
<div class="how"><b>How the total is worked out</b><ul><li>Online test marks include the video question (${fmt(report.videoMax)} marks). Where a reviewer entered no mark, the video was scored ${fmt(report.videoMax * 0.6)} to ${fmt(report.videoMax * 0.9)} by the candidate's performance in the rest of the test, as instructed by HR.</li><li>AI interview marks are the scores as given. A candidate who has not taken it, or whose interview could not be scored, counts as 0 for it.</li><li>Total = average of the test + video percentage and the AI interview percentage. Pass mark set by HR: ${esc(mark)}.</li></ul></div>
<h2>How the group did</h2>
<div class="grid2"><div class="box"><h3>Total score spread</h3>${hist}<div class="meta">Candidates in each band of total score (out of 100).</div></div>
<div class="box"><h3>Test vs AI interview</h3><div class="meta" style="margin-bottom:5px">Split at the group's middle score (test ${fmt(a.medians.oa)}%, AI ${fmt(a.medians.ai)}%).</div><div class="quads">${quad("Strong in both", a.quad.both)}${quad("Strong test, weaker AI", a.quad.testOnly)}${quad("Weaker test, stronger AI", a.quad.aiOnly)}${quad("Weaker in both", a.quad.neither)}</div>
<h3 style="margin-top:8px">Online test by section</h3><table><tbody>${a.sectionStats.map((x) => `<tr><td>${esc(x.title)} <span class="meta">(${x.count} questions)</span></td><td class="num"><span class="bar" style="width:${Math.round(x.pct * 0.8)}px"></span>${fmt(x.pct)}%</td></tr>`).join("")}</tbody></table>
<h3 style="margin-top:8px">AI interview by competency</h3><table><tbody>${a.competencies.map((c) => `<tr><td style="text-transform:capitalize">${esc(c.name)}</td><td class="num"><span class="bar" style="width:${Math.round(c.pct * 0.8)}px"></span>${fmt(c.pct)}%</td></tr>`).join("")}</tbody></table></div></div>
<h2>Key points</h2><ul class="obs"><li><b>${s.appeared} of ${s.invited}</b> candidates appeared (${attendance}%). <b>${s.passed}</b> passed on the total; the top total is ${fmt(s.top)} (${esc(best?.name || "-")}).</li><li><b>${people.filter((p) => p.oaPercent >= (p.passPercent ?? 40)).length} of ${people.length}</b> reach the pass mark on the online test with video alone (average ${fmt(avgOa)}%). The AI interview average is ${fmt(avgAi)}%, and ${people.filter((p) => !p.aiTaken).length} candidates have no AI score, which counts as 0.</li>${sorted.length > 1 ? `<li>In the test the group did best in <b>${esc(sorted[0].title)}</b> (${fmt(sorted[0].pct)}%) and found <b>${esc(sorted[sorted.length - 1].title)}</b> hardest (${fmt(sorted[sorted.length - 1].pct)}%).</li>` : ""}<li><b>${a.quad.both.length}</b> candidates are above the middle on both the test and the AI interview.</li></ul>
</div>
<div class="page p2">
<h2 style="margin-top:0">Ranking: test, video and AI interview <span class="tag">${people.length} candidates</span></h2>
<table class="rank-t"><thead><tr><th class="num" style="width:5%">#</th><th>Candidate</th><th>Email</th><th>Phone</th><th class="num">Test + video</th><th class="num">AI interview</th><th class="num">Total</th><th>Result</th></tr></thead><tbody>${people.map(row).join("")}</tbody></table>
${report.absent.length ? `<h2>Did not appear <span class="tag">${report.absent.length}</span></h2><div class="absent">${report.absent.map((p) => esc(p.name)).join(", ")}</div>` : ""}
<footer>${esc(brand.name)} - ${esc(title)} - Prepared ${esc(generatedAt)} with WorkmateIQ. AI evaluation is decision support, not a hiring decision.</footer>
</div></body></html>`
}
