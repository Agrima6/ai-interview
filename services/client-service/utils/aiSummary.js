/**
 * A two-page summary of the AI interview: results at a glance and the ranked list. Rendering only; the data is the same as the full
 * AI report (utils/aiReport.js, collected by scripts/ai-report-data.js).
 */
import { prepareAiReport } from "./aiReport.js"

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]))
const initials = (name) => String(name || "?").split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase()
const r1 = (n) => Math.round(n * 10) / 10
const fmt = (n) => (n === null || n === undefined || Number.isNaN(n) ? "-" : Number.isInteger(n) ? String(n) : String(r1(n)))
const avg = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null)
const band = (v) => (v >= 70 ? "strong" : v >= 50 ? "adequate" : "weak")

export const renderAiSummaryHtml = ({ candidates, brand, title, generatedAt }) => {
    const d = prepareAiReport(candidates); const s = d.summary
    const color = /^#[0-9a-f]{6}$/i.test(brand.color || "") ? brand.color : "#B9141A"
    const logo = brand.logoDataUri ? `<img class="logo" src="${brand.logoDataUri}" alt="">` : `<div class="logo mono">${esc(initials(brand.name))}</div>`
    // "Scored": the AI evaluated at least one answer. The others finished the interview without an answer it could score.
    const answered = d.ranked.filter((r) => r.score > 0)
    const noAnswers = d.ranked.filter((r) => !(r.score > 0))
    const comp = {}; const recs = {}
    for (const r of answered) {
        if (!r.insufficient) for (const [k, v] of Object.entries(r.competencies || {})) (comp[k] ||= []).push(Number(v))
        const rec = String(r.content?.overall?.recommendation || "").replace(/_/g, " "); if (rec) recs[rec] = (recs[rec] || 0) + 1
    }
    const competencies = Object.entries(comp).map(([k, v]) => ({ name: k.replace(/_/g, " "), pct: r1(avg(v)) })).sort((a, b) => b.pct - a.pct)
    const scores = answered.map((r) => r.score).filter((x) => x !== null)
    const bins = Array.from({ length: 10 }, () => 0); for (const r of d.ranked) bins[Math.min(9, Math.floor((r.score ?? 0) / 10))] += 1
    const top = Math.max(1, ...bins)
    const hist = `<svg viewBox="0 0 400 120" class="hist">${bins.map((n, i) => { const h = Math.round((n / top) * 78); return `<rect x="${i * 40 + 6}" y="${92 - h}" width="28" height="${h}" rx="3" fill="${color}" opacity="${n ? 0.9 : 0.12}"/>${n ? `<text x="${i * 40 + 20}" y="${87 - h}" text-anchor="middle" font-size="11" font-weight="700" fill="#374151">${n}</text>` : ""}<text x="${i * 40 + 20}" y="108" text-anchor="middle" font-size="9" fill="#6b7280">${i * 10}-${i * 10 + 9}</text>` }).join("")}</svg>`
    const median = scores.length ? [...scores].sort((a, b) => a - b)[Math.floor(scores.length / 2)] : null
    const best = d.ranked[0]
    const answeredOf = (r) => `${esc(r.content?.answered_questions ?? "-")}/${esc(r.content?.asked_questions ?? (r.content?.questions || []).length)}`
    const row = (r) => `<tr><td class="num rank">${r.rank}</td><td><b>${esc(r.name)}</b></td><td class="meta">${esc(r.email)}</td><td class="meta">${esc(r.phone || "")}</td><td class="num"><span class="pill ${r.score === null ? "" : band(r.score)}">${r.score === null ? "-" : `${esc(r.score)}%`}</span></td><td class="num">${answeredOf(r)}</td><td class="meta" style="text-transform:capitalize">${esc(String(r.content?.overall?.recommendation || (r.insufficient ? "no answers to evaluate" : "-")).replace(/_/g, " "))}</td></tr>`
    const topComp = competencies[0]; const lowComp = competencies[competencies.length - 1]
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)} - AI interview summary</title>
<style>
:root{--brand:${color};--ink:#111827;--mut:#6b7280;--line:#e5e7eb;--ok:#15803d;--bad:#b91c1c;--soft:#f8fafc}
@page{size:A4 portrait;margin:11mm 11mm 12mm}
*{box-sizing:border-box}html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;font-family:${brand.fontFamily ? `"${esc(brand.fontFamily)}",` : ""}Inter,"Segoe UI",system-ui,sans-serif;color:var(--ink);font-size:10.5px;line-height:1.4}
.watermark{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;z-index:0;pointer-events:none}.watermark img{width:340px;height:340px;object-fit:contain;opacity:.05;filter:grayscale(1)}
.page{position:relative;z-index:1}.p1{break-after:page}
header.top{display:flex;align-items:center;gap:14px;padding-bottom:9px;border-bottom:3px solid var(--brand)}.logo{height:46px;max-width:150px;object-fit:contain}.logo.mono{width:46px;border-radius:10px;background:var(--brand);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:17px}
header h1{margin:0;font-size:19px}header p{margin:2px 0 0;color:var(--mut)}header .right{margin-left:auto;text-align:right;color:var(--mut);font-size:9.5px}header .right b{display:block;color:var(--ink);font-size:11px}
.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:12px 0}.kpi{border:1px solid var(--line);border-radius:10px;padding:8px 11px}.kpi small{display:block;color:var(--mut);font-size:9px;text-transform:uppercase;letter-spacing:.04em;font-weight:600}.kpi b{font-size:22px}.kpi span{display:block;color:var(--mut);font-size:9.5px}.kpi.brand b{color:var(--brand)}
h2{font-size:13px;margin:15px 0 6px}h3{font-size:10.5px;margin:0 0 6px;color:var(--brand);text-transform:uppercase;letter-spacing:.04em}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:12px}.box{border:1px solid var(--line);border-radius:10px;padding:10px 12px}.hist{width:100%;height:130px}
table{width:100%;border-collapse:collapse}td{padding:4px 7px;border-bottom:1px solid var(--line)}th{background:var(--brand);color:#fff;text-align:left;font-size:9px;padding:5px 7px}th.num{text-align:right}.num{text-align:right;font-variant-numeric:tabular-nums}.meta{color:var(--mut);font-size:9px}
.bar{display:inline-block;height:7px;border-radius:4px;background:var(--brand);vertical-align:middle;margin-right:6px}
ul.obs{margin:0;padding-left:16px}ul.obs li{margin:3px 0}.rank{font-weight:800;color:var(--mut)}
.pill{display:inline-block;padding:1px 8px;border-radius:99px;font-size:9px;font-weight:700;background:#e5e7eb;color:#374151}.pill.strong{background:#bbf7d0;color:#14532d}.pill.adequate{background:#fde68a;color:#78350f}.pill.weak{background:#fecaca;color:#7f1d1d}
.list{font-size:9.5px;color:#374151;margin:4px 0}.cnt{font-weight:600;font-size:9.5px;background:var(--soft);border:1px solid var(--line);border-radius:99px;padding:0 8px;margin-left:5px;color:var(--mut)}
.how{background:var(--soft);border:1px solid var(--line);border-left:4px solid var(--brand);border-radius:8px;padding:7px 12px;color:#374151;font-size:10px}
footer{margin-top:10px;color:#9ca3af;font-size:9px;border-top:1px solid var(--line);padding-top:5px}
</style></head><body>
${brand.logoDataUri ? `<div class="watermark" aria-hidden="true"><img src="${brand.logoDataUri}" alt=""></div>` : ""}
<div class="page p1">
<header class="top">${logo}<div><h1>${esc(title)}</h1><p>AI interview: summary</p></div><div class="right"><b>${esc(brand.name)}</b>Prepared ${esc(generatedAt)}</div></header>
<section class="kpis"><div class="kpi"><small>Added to the interview</small><b>${s.added}</b></div><div class="kpi"><small>Finished</small><b>${s.finished}</b><span>${d.pending.length} not taken yet</span></div><div class="kpi"><small>Scored</small><b>${answered.length}</b><span>${noAnswers.length} had nothing to score</span></div><div class="kpi brand"><small>Average score</small><b>${scores.length ? `${fmt(avg(scores))}%` : "-"}</b><span>of those scored</span></div>
<div class="kpi"><small>Highest</small><b>${s.highest === null ? "-" : `${s.highest}%`}</b><span>${esc(best?.name || "")}</span></div><div class="kpi"><small>Middle score</small><b>${median === null ? "-" : `${fmt(median)}%`}</b></div><div class="kpi"><small>Lowest (scored)</small><b>${scores.length ? `${Math.min(...scores)}%` : "-"}</b></div><div class="kpi"><small>70% or more</small><b>${d.ranked.filter((r) => (r.score ?? 0) >= 70).length}</b><span>${d.ranked.filter((r) => (r.score ?? 0) >= 50).length} at 50% or more</span></div></section>
<div class="how"><b>About the scores.</b> The AI interviewer asks questions from the candidate's role and CV, scores each answer for content and communication, and combines them into one score out of 100. The score is decision support, not a hiring decision. A candidate who finished the interview without an answer the AI could score shows 0%.</div>
<h2>How the group did</h2>
<div class="grid2"><div class="box"><h3>Score spread</h3>${hist}<div class="meta">Candidates in each band of AI score (out of 100).</div></div>
<div class="box"><h3>Average by competency</h3><table><tbody>${competencies.map((c) => `<tr><td style="text-transform:capitalize">${esc(c.name)}</td><td class="num"><span class="bar" style="width:${Math.round(c.pct * 1.1)}px"></span>${fmt(c.pct)}%</td></tr>`).join("") || '<tr><td class="meta">No competency data.</td></tr>'}</tbody></table>
<h3 style="margin-top:12px">AI recommendation</h3><table><tbody>${Object.entries(recs).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<tr><td style="text-transform:capitalize">${esc(k)}</td><td class="num">${v}</td></tr>`).join("") || '<tr><td class="meta">-</td></tr>'}${noAnswers.length ? `<tr><td>Nothing to score</td><td class="num">${noAnswers.length}</td></tr>` : ""}</tbody></table></div></div>
<h2>Key points</h2><ul class="obs"><li><b>${s.finished} of ${s.added}</b> candidates finished the AI interview; ${d.pending.length} have not taken it yet.</li><li><b>${noAnswers.length}</b> finished without an answer the AI could score, so they show 0%.</li><li>Among the ${answered.length} who were scored, the average score is <b>${scores.length ? `${fmt(avg(scores))}%` : "-"}</b> and the highest is <b>${s.highest === null ? "-" : `${s.highest}%`}</b> (${esc(best?.name || "-")}).</li>${topComp && lowComp && topComp !== lowComp ? `<li>The group was strongest in <b style="text-transform:capitalize">${esc(topComp.name)}</b> (${fmt(topComp.pct)}% on average) and weakest in <b style="text-transform:capitalize">${esc(lowComp.name)}</b> (${fmt(lowComp.pct)}%).</li>` : ""}<li>Full answers, AI review and transcripts are in the detailed AI report.</li></ul>
</div>
<div class="page">
<h2 style="margin-top:0">Ranking: AI interview <span class="cnt">${d.ranked.length} candidates</span></h2>
<table><thead><tr><th class="num" style="width:5%">#</th><th>Candidate</th><th>Email</th><th>Phone</th><th class="num">AI score</th><th class="num">Answered</th><th>AI recommendation</th></tr></thead><tbody>${d.ranked.map(row).join("")}</tbody></table>
${d.pending.length ? `<h2>Not taken yet <span class="cnt">${d.pending.length}</span></h2><div class="list">${d.pending.map((r) => `${esc(r.name)} (${esc(r.phone || r.email)})`).join(", ")}</div>` : ""}
<footer>${esc(brand.name)} - ${esc(title)} - Prepared ${esc(generatedAt)} with WorkmateIQ. AI evaluation is decision support, not a hiring decision.</footer>
</div></body></html>`
}
